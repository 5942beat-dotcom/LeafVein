// Windowless, single-cut audio for the Windows package. Only the desktop
// launcher supplies the cut name. The pipe carries position and gain, never
// filenames, commands or encoded media.
#define NOMINMAX
#include <windows.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <wrl/client.h>
#include <xaudio2.h>
#include <algorithm>
#include <cstdio>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

using Microsoft::WRL::ComPtr;

namespace {
void require(bool valid) { if (!valid) throw E_INVALIDARG; }
void check(HRESULT hr) { if (FAILED(hr)) throw hr; }

std::wstring localFilm(const wchar_t* cut) {
    require(!wcscmp(cut, L"short") || !wcscmp(cut, L"full") ||
            !wcscmp(cut, L"short-zh") || !wcscmp(cut, L"full-zh") ||
            !wcscmp(cut, L"short-en") || !wcscmp(cut, L"full-en"));
    wchar_t location[32768];
    const auto n = GetModuleFileNameW(nullptr, location, ARRAYSIZE(location));
    require(n > 0 && n < ARRAYSIZE(location));
    std::wstring dir(location, n);
    dir.resize(dir.find_last_of(L'\\'));
    dir.resize(dir.find_last_of(L'\\'));
    dir += L"\\cinema";
    const DWORD attrs = GetFileAttributesW(dir.c_str());
    require((attrs & FILE_ATTRIBUTE_DIRECTORY) && !(attrs & FILE_ATTRIBUTE_REPARSE_POINT));
    std::wstring file = dir + L"\\" + cut + L".mp4";
    WIN32_FILE_ATTRIBUTE_DATA st{};
    require(GetFileAttributesExW(file.c_str(), GetFileExInfoStandard, &st) &&
            !(st.dwFileAttributes & (FILE_ATTRIBUTE_REPARSE_POINT | FILE_ATTRIBUTE_DIRECTORY)) &&
            !st.nFileSizeHigh && st.nFileSizeLow >= 64 && st.nFileSizeLow <= 48 * 1024 * 1024);
    return file;
}

struct Track {
    WAVEFORMATEX format{};
    std::vector<BYTE> samples;

    explicit Track(const std::wstring& file) {
        // Decode only the audio. There is no second renderer for the 4K video.
        ComPtr<IMFSourceReader> reader;
        check(MFCreateSourceReaderFromURL(file.c_str(), nullptr, &reader));
        constexpr DWORD audio = static_cast<DWORD>(MF_SOURCE_READER_FIRST_AUDIO_STREAM);
        check(reader->SetStreamSelection(static_cast<DWORD>(MF_SOURCE_READER_ALL_STREAMS), FALSE));
        check(reader->SetStreamSelection(audio, TRUE));
        ComPtr<IMFMediaType> pcm;
        check(MFCreateMediaType(&pcm));
        check(pcm->SetGUID(MF_MT_MAJOR_TYPE, MFMediaType_Audio));
        check(pcm->SetGUID(MF_MT_SUBTYPE, MFAudioFormat_PCM));
        check(reader->SetCurrentMediaType(audio, nullptr, pcm.Get()));
        ComPtr<IMFMediaType> type;
        check(reader->GetCurrentMediaType(audio, &type));
        const UINT32 rate = MFGetAttributeUINT32(type.Get(), MF_MT_AUDIO_SAMPLES_PER_SECOND, 0);
        const UINT32 channels = MFGetAttributeUINT32(type.Get(), MF_MT_AUDIO_NUM_CHANNELS, 0);
        require((channels == 1 || channels == 2) && rate >= 8000 && rate <= 96000 &&
                MFGetAttributeUINT32(type.Get(), MF_MT_AUDIO_BITS_PER_SAMPLE, 0) == 16);
        format = { WAVE_FORMAT_PCM, WORD(channels), rate, rate * channels * 2, WORD(channels * 2), 16, 0 };
        const size_t limit = 16u * format.nAvgBytesPerSec;
        samples.reserve(limit);
        for (unsigned count = 0; ; ++count) {
            require(count < 4096);
            DWORD flags = 0;
            ComPtr<IMFSample> sample;
            check(reader->ReadSample(audio, 0, nullptr, &flags, nullptr, &sample));
            require(!(flags & (MF_SOURCE_READERF_ERROR | MF_SOURCE_READERF_CURRENTMEDIATYPECHANGED)));
            if (sample) {
                ComPtr<IMFMediaBuffer> buffer;
                check(sample->ConvertToContiguousBuffer(&buffer));
                DWORD length = 0;
                check(buffer->GetCurrentLength(&length));
                require(length <= limit - samples.size() && length % format.nBlockAlign == 0);
                const size_t offset = samples.size();
                samples.resize(offset + length);
                if (length) {
                    BYTE* data = nullptr;
                    check(buffer->Lock(&data, nullptr, nullptr));
                    std::memcpy(samples.data() + offset, data, length);
                    check(buffer->Unlock());
                }
            }
            if (flags & MF_SOURCE_READERF_ENDOFSTREAM) break;
        }
        require(samples.size() >= format.nAvgBytesPerSec / 2);
    }
};

struct DropVoice {
    void operator()(IXAudio2Voice* voice) const { voice->DestroyVoice(); }
};

class Output {
    const Track& track;
    ComPtr<IXAudio2> engine;
    std::unique_ptr<IXAudio2MasteringVoice, DropVoice> master;
    std::unique_ptr<IXAudio2SourceVoice, DropVoice> voice;
    DWORD origin = 0;
    DWORD lastAheadFrame = 0;
    bool running = false;
    bool ahead = false;
    bool finished = false;

    void pause() {
        if (running) check(voice->Stop());
        running = false;
    }

    void resume(unsigned gain) {
        check(voice->SetVolume(gain / 100.f));
        if (!running) check(voice->Start());
        running = true;
    }
public:
    explicit Output(const Track& source) : track(source) {
        check(XAudio2Create(&engine));
        IXAudio2MasteringVoice* sink = nullptr;
        check(engine->CreateMasteringVoice(&sink));
        master.reset(sink);
    }

    void sync(unsigned ms, unsigned gain) {
        require(ms <= 16000 && gain <= 100);
        const auto& f = track.format;
        const DWORD frame = ms * f.nSamplesPerSec / 1000;
        if (finished) return;
        if (frame >= track.samples.size() / f.nBlockAlign) {
            pause();
            finished = true;
            return;
        }
        if (!gain) {
            // Keep the source cursor across mute, buffering and pause.
            pause();
            ahead = false;
            return;
        }
        if (voice) {
            XAUDIO2_VOICE_STATE state{};
            voice->GetState(&state);
            // END_OF_STREAM can reset SamplesPlayed. A delayed clock must
            // never enqueue another copy of a completed opening.
            if (!state.BuffersQueued) return;
            auto actual = origin + state.SamplesPlayed;
            const DWORD tolerance = f.nSamplesPerSec / 10;
            if (running && actual + tolerance < frame) {
                // The mixer can advance while this thread is descheduled.
                // Recheck the cursor after stopping, before replacing the buffer.
                pause();
                voice->GetState(&state);
                if (!state.BuffersQueued) return;
                actual = origin + state.SamplesPlayed;
            }
            if (actual > frame + tolerance) {
                // Consecutive clock messages can be late while the video advances.
                // Wait in place only when the video stops making progress.
                if (ahead && frame <= lastAheadFrame) pause();
                lastAheadFrame = frame;
                ahead = true;
                return;
            }
            ahead = false;
            if (actual + tolerance >= frame) {
                resume(gain);
                return;
            }
            // The opening has no backward seek control. Only jump forward.
            voice.reset();
        }
        IXAudio2SourceVoice* source = nullptr;
        check(engine->CreateSourceVoice(&source, &f));
        voice.reset(source);
        XAUDIO2_BUFFER buffer{};
        buffer.Flags = XAUDIO2_END_OF_STREAM;
        buffer.pAudioData = track.samples.data();
        buffer.AudioBytes = static_cast<UINT32>(track.samples.size());
        buffer.PlayBegin = origin = frame;
        check(voice->SubmitSourceBuffer(&buffer));
        resume(gain);
    }
};

void play(const wchar_t* cut) {
    const auto input = GetStdHandle(STD_INPUT_HANDLE);
    require(GetFileType(input) == FILE_TYPE_PIPE && GetFileType(GetStdHandle(STD_OUTPUT_HANDLE)) == FILE_TYPE_PIPE);
    const Track track(localFilm(cut));
    Output output(track);
    require(std::puts("ready") >= 0 && !std::fflush(stdout));
    // Fixed 3-byte messages. EOF, a stalled controller or a stale process
    // must all release the output, even if the movie has not finished.
    const auto deadline = GetTickCount64() + 23000;
    auto pulse = GetTickCount64();
    while (GetTickCount64() < deadline && GetTickCount64() - pulse < 1800) {
        DWORD available = 0;
        if (!PeekNamedPipe(input, nullptr, 0, nullptr, &available, nullptr)) return;
        if (available < 3) { Sleep(6); continue; }
        BYTE msg[3];
        DWORD count;
        if (!ReadFile(input, msg, 3, &count, nullptr) || count != 3) return;
        output.sync(msg[0] | (msg[1] << 8), msg[2]);
        pulse = GetTickCount64();
    }
}
} // namespace

int wmain(int argc, wchar_t** argv) {
    if (argc != 2 || FAILED(CoInitializeEx(nullptr, COINIT_MULTITHREADED))) return 1;
    int result = 1;
    if (SUCCEEDED(MFStartup(MF_VERSION))) {
        try { play(argv[1]); result = 0; } catch (...) {}
        MFShutdown();
    }
    CoUninitialize();
    return result;
}
