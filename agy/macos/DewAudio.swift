// macOS native opening audio fallback for Morning Dew (rhinelab-dew).
// Protocol-compatible with LeafVein engine/OpeningAudio.cpp (MIT).
// Decodes only the audio track from the plugin's verified local opening MP4,
// prints "ready\n", then syncs to 3-byte [ms_lo, ms_hi, gain] packets on stdin.

import AVFoundation
import Darwin
import Foundation

struct AudioError: Error {}

func resolveLocalFilm(mode: String, voice: String) throws -> URL {
    guard mode == "short" || mode == "full" else { throw AudioError() }
    guard voice == "ja" || voice == "zh" || voice == "en" else { throw AudioError() }

    let exePath = CommandLine.arguments[0]
    let resolvedExe = URL(fileURLWithPath: exePath).resolvingSymlinksInPath()
    let pluginRoot = resolvedExe.deletingLastPathComponent().deletingLastPathComponent()

    var dir = pluginRoot
    let segments = voice == "ja" ? ["media"] : ["media", voice]
    let fm = FileManager.default
    for seg in segments {
        dir = dir.appendingPathComponent(seg)
        let attrs = try fm.attributesOfItem(atPath: dir.path)
        guard let ftype = attrs[.type] as? FileAttributeType, ftype == .typeDirectory else {
            throw AudioError()
        }
    }

    let fileURL = dir.appendingPathComponent("\(mode).mp4")
    let attrs = try fm.attributesOfItem(atPath: fileURL.path)
    guard let ftype = attrs[.type] as? FileAttributeType, ftype == .typeRegular else {
        throw AudioError()
    }
    guard let size = (attrs[.size] as? NSNumber)?.int64Value, size >= 64, size <= 48 * 1024 * 1024 else {
        throw AudioError()
    }
    return fileURL
}

func decodeAudioTrack(url: URL) throws -> AVAudioPCMBuffer {
    let asset = AVURLAsset(url: url)
    let tracks = asset.tracks(withMediaType: .audio)
    guard let track = tracks.first else { throw AudioError() }

    let reader = try AVAssetReader(asset: asset)
    let outputSettings: [String: Any] = [
        AVFormatIDKey: kAudioFormatLinearPCM,
        AVLinearPCMBitDepthKey: 32,
        AVLinearPCMIsFloatKey: true,
        AVLinearPCMIsBigEndianKey: false,
        AVLinearPCMIsNonInterleaved: false,
        AVSampleRateKey: 48000,
        AVNumberOfChannelsKey: 2,
    ]
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: outputSettings)
    output.alwaysCopiesSampleData = false
    guard reader.canAdd(output) else { throw AudioError() }
    reader.add(output)
    guard reader.startReading() else { throw AudioError() }

    let sampleRate: Double = 48000
    let channels: AVAudioChannelCount = 2
    let bytesPerFrame = 8 // 2ch * 4 bytes Float32
    let maxBytes = 16 * Int(sampleRate) * bytesPerFrame
    var raw = Data()
    raw.reserveCapacity(min(maxBytes, 8 * 1024 * 1024))

    var packetCount = 0
    while reader.status == .reading {
        packetCount += 1
        if packetCount > 4096 { throw AudioError() }
        guard let sampleBuffer = output.copyNextSampleBuffer() else { break }
        guard let blockBuffer = CMSampleBufferGetDataBuffer(sampleBuffer) else { continue }
        var lengthAtOffset = 0
        var totalLength = 0
        var dataPointer: UnsafeMutablePointer<Int8>?
        let status = CMBlockBufferGetDataPointer(
            blockBuffer,
            atOffset: 0,
            lengthAtOffsetOut: &lengthAtOffset,
            totalLengthOut: &totalLength,
            dataPointerOut: &dataPointer
        )
        guard status == kCMBlockBufferNoErr, let ptr = dataPointer, totalLength > 0 else { continue }
        if raw.count + totalLength > maxBytes { throw AudioError() }
        raw.append(UnsafeBufferPointer(start: ptr, count: totalLength))
    }

    guard reader.status == .completed || reader.status == .reading else { throw AudioError() }
    let frameCount = raw.count / bytesPerFrame
    guard frameCount >= Int(sampleRate) / 2 else { throw AudioError() }

    guard let format = AVAudioFormat(
        standardFormatWithSampleRate: sampleRate,
        channels: channels
    ) else { throw AudioError() }

    guard let pcmBuffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frameCount)) else {
        throw AudioError()
    }
    pcmBuffer.frameLength = AVAudioFrameCount(frameCount)
    guard let chData = pcmBuffer.floatChannelData else { throw AudioError() }
    let left = chData[0]
    let right = chData[1]
    raw.withUnsafeBytes { src in
        let floats = src.bindMemory(to: Float.self)
        for i in 0..<frameCount {
            left[i] = floats[i * 2]
            right[i] = floats[i * 2 + 1]
        }
    }
    return pcmBuffer
}

final class AudioController {
    private let fullBuffer: AVAudioPCMBuffer
    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private let sampleRate: Double
    private let totalFrames: Int

    private var originFrame: Int = 0
    private var lastAheadFrame: Int = 0
    private var running = false
    private var scheduled = false
    private var ahead = false
    private var finished = false

    init(buffer: AVAudioPCMBuffer) throws {
        self.fullBuffer = buffer
        self.sampleRate = buffer.format.sampleRate
        self.totalFrames = Int(buffer.frameLength)
        engine.attach(player)
        engine.connect(player, to: engine.mainMixerNode, format: buffer.format)
        engine.prepare()
        try engine.start()
    }

    deinit {
        player.stop()
        engine.stop()
    }

    private func pauseOutput() {
        if running {
            player.pause()
            running = false
        }
    }

    private func resumeOutput(gain: UInt32) {
        player.volume = Float(gain) / 100.0
        if !running {
            player.play()
            running = true
        }
    }

    private func currentFrame() -> Int? {
        guard scheduled, let nodeTime = player.lastRenderTime, let playerTime = player.playerTime(forNodeTime: nodeTime) else {
            return nil
        }
        return originFrame + max(0, Int(playerTime.sampleTime))
    }

    private func scheduleFrom(frame: Int) {
        player.stop()
        running = false
        scheduled = false
        let remaining = totalFrames - frame
        guard remaining > 0 else {
            finished = true
            return
        }
        let format = fullBuffer.format
        guard let slice = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(remaining)) else {
            finished = true
            return
        }
        slice.frameLength = AVAudioFrameCount(remaining)
        if let srcCh = fullBuffer.floatChannelData, let dstCh = slice.floatChannelData {
            let channels = Int(format.channelCount)
            for ch in 0..<channels {
                memcpy(dstCh[ch], srcCh[ch].advanced(by: frame), remaining * MemoryLayout<Float>.size)
            }
        }
        originFrame = frame
        scheduled = true
        player.scheduleBuffer(slice, at: nil, options: []) { [weak self] in
            _ = self
        }
    }

    func sync(ms: UInt32, gain: UInt32) {
        guard ms <= 16000, gain <= 100 else { return }
        let frame = Int(Double(ms) * sampleRate / 1000.0)
        if finished { return }
        if frame >= totalFrames {
            pauseOutput()
            finished = true
            return
        }
        if gain == 0 {
            pauseOutput()
            ahead = false
            return
        }
        let tolerance = Int(sampleRate / 10.0)
        if scheduled, let actual = currentFrame() {
            if actual >= totalFrames {
                finished = true
                return
            }
            if actual > frame + tolerance {
                if ahead && frame <= lastAheadFrame {
                    pauseOutput()
                }
                lastAheadFrame = frame
                ahead = true
                return
            }
            ahead = false
            if actual + tolerance >= frame {
                resumeOutput(gain: gain)
                return
            }
        }
        scheduleFrom(frame: frame)
        resumeOutput(gain: gain)
    }
}

func nowMs() -> UInt64 {
    var ts = timespec()
    clock_gettime(CLOCK_MONOTONIC, &ts)
    return UInt64(ts.tv_sec) * 1000 + UInt64(ts.tv_nsec) / 1_000_000
}

func main() -> Int32 {
    let args = CommandLine.arguments
    if args.count == 2 && args[1] == "--inspect" {
        print("ok")
        fflush(stdout)
        return 0
    }
    guard args.count == 3 else { return 1 }

    do {
        let url = try resolveLocalFilm(mode: args[1], voice: args[2])
        let buffer = try decodeAudioTrack(url: url)
        let controller = try AudioController(buffer: buffer)

        let fd = STDIN_FILENO
        let flags = fcntl(fd, F_GETFL)
        if flags >= 0 { _ = fcntl(fd, F_SETFL, flags | O_NONBLOCK) }

        fputs("ready\n", stdout)
        fflush(stdout)

        let deadline = nowMs() + 23_000
        var pulse = nowMs()
        var pending = [UInt8]()
        pending.reserveCapacity(16)
        var chunk = [UInt8](repeating: 0, count: 64)

        while true {
            let t = nowMs()
            if t >= deadline || t &- pulse >= 1800 { break }

            var pfd = pollfd(fd: fd, events: Int16(POLLIN), revents: 0)
            let pr = poll(&pfd, 1, 10)
            if pr < 0 {
                if errno == EINTR { continue }
                break
            }
            if pr == 0 { continue }

            let n = read(fd, &chunk, chunk.count)
            if n == 0 { break }
            if n < 0 {
                if errno == EAGAIN || errno == EWOULDBLOCK || errno == EINTR { continue }
                break
            }
            pending.append(contentsOf: chunk[0..<n])
            var idx = 0
            while idx + 3 <= pending.count {
                let ms = UInt32(pending[idx]) | (UInt32(pending[idx + 1]) << 8)
                let gain = UInt32(pending[idx + 2])
                controller.sync(ms: ms, gain: gain)
                pulse = nowMs()
                idx += 3
            }
            if idx > 0 {
                pending.removeFirst(idx)
            }
        }
        return 0
    } catch {
        return 1
    }
}

exit(main())
