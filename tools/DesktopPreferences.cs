using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using ThemeFile = LeafVein.WorkspaceTheme.ThemeFile;

namespace LeafVein {
    internal sealed class DesktopPreferences {
        const int TicketLimit = 547;
        const int MaxTickets = 16;
        const string InvalidSetup = "待应用的向导设置异常。请检查叶脉数据目录。";
        static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
        readonly string home, modePath, consentPath;
        Setup setup;

        sealed class Setup {
            internal ThemeFile File, Earlier;
            internal List<string> History;
            internal string Mode, Prior, Payload;
            internal Setup Other;
        }

        internal string Mode { get; private set; }
        internal string Meter { get; private set; }

        internal DesktopPreferences(string home) {
            if (String.IsNullOrWhiteSpace(home) || Path.GetPathRoot(home).Length != 3)
                throw new IOException("无法获取本机应用数据目录。");
            this.home = Path.GetFullPath(home);
            Launcher.CheckPath(this.home);
            modePath = Path.Combine(this.home, "launch-mode-v1.txt");
            consentPath = Path.Combine(this.home, "consent-v1.txt");
            var mode = ReadChoice(modePath);
            var meter = ReadChoice(consentPath);
            Mode = ValidMode(mode) ? mode : null;
            Meter = ValidMeter(meter) ? meter : null;
        }

        static bool ValidMode(string mode) {
            return mode == "Workspace" || mode == "Isolated";
        }

        static bool ValidMeter(string meter) {
            return meter == "On" || meter == "Off";
        }

        static string ReadChoice(string path) {
            Launcher.CheckPath(path);
            if (!File.Exists(path)) return null;
            using (var input = File.OpenRead(path))
            using (var reader = new StreamReader(input, Utf8)) {
                // Values are legacy single words, with optional whitespace and BOM.
                if (input.Length > 512) return null;
                return reader.ReadToEnd().Trim();
            }
        }

        string ConsentSummary() {
            try {
                var current = ReadChoice(consentPath);
                if (current == null) return "尚未记录额度授权。";
                if (current == "On") return "当前已允许查询额度。";
                if (current == "Off") return "当前未允许查询额度。";
            } catch (Exception) {}
            return "无法读取当前额度授权。请重新打开启动设置核对。";
        }

        // The renderer validates the JSON fields. Keep the original text and receipt intact.
        static string CheckTicket(string value, string edition) {
            if (String.IsNullOrEmpty(value)) return null;
            if (value.Length > TicketLimit || Utf8.GetByteCount(value) > TicketLimit ||
                !Regex.IsMatch(value, @"\A[a-f0-9]{32}-" + edition + @":\{[^\x00\r\n]{0,510}\}\z"))
                throw new InvalidDataException(InvalidSetup);
            return value;
        }

        // Older launchers still see their single pending ticket. Attach previous
        // unacknowledged choices only to the exact ticket that superseded them.
        static List<string> ReadEarlier(ThemeFile file, string prior, string edition) {
            var history = new List<string>();
            if (prior == null || file.Before == null) return history;
            string text;
            using (var input = File.OpenRead(file.Target))
            using (var reader = new StreamReader(input, Utf8)) {
                if (input.Length > MaxTickets * (TicketLimit + 1)) throw new InvalidDataException(InvalidSetup);
                text = reader.ReadToEnd();
            }
            var rows = text.Split('\n');
            // An older host can have consumed or replaced the head on its own.
            if (rows[0] != prior.Substring(0, 34)) return history;
            if (rows.Length < 2 || rows.Length > MaxTickets) throw new InvalidDataException(InvalidSetup);
            var ids = new HashSet<string> { rows[0] };
            for (int i = 1; i < rows.Length; i++) {
                var ticket = CheckTicket(rows[i], edition);
                if (ticket == null || !ids.Add(ticket.Substring(0, 34))) throw new InvalidDataException(InvalidSetup);
                history.Add(ticket);
            }
            return history;
        }

        Setup ReadSetup(string mode, string edition) {
            var path = Path.Combine(home, "setup-pending-v1-" + mode + "-" + edition + ".txt");
            var file = new ThemeFile(path);
            string prior = null;
            if (file.Before != null) {
                Launcher.CheckPath(path);
                using (var input = File.OpenRead(path))
                using (var reader = new StreamReader(input, Utf8)) {
                    if (input.Length > TicketLimit) throw new InvalidDataException(InvalidSetup);
                    prior = CheckTicket(reader.ReadToEnd(), edition);
                }
            }
            var earlier = new ThemeFile(path + ".earlier");
            return new Setup { File = file, Earlier = earlier, History = ReadEarlier(earlier, prior, edition),
                Mode = mode, Prior = prior, Payload = prior };
        }

        // The watcher can encounter login before the renderer sees the ticket.
        // Retire only overlapping, shared choices in the other edition's queue.
        // Keep the other payload local and publish both queues in the same save.
        Setup Superseded(string mode, string edition, string preferences) {
            var json = new JavaScriptSerializer { MaxJsonLength = 512, RecursionLimit = 4 };
            var selected = json.Deserialize<Dictionary<string,object>>(preferences);
            if (selected == null) throw new InvalidDataException(InvalidSetup);
            var fields = new HashSet<string>(StringComparer.Ordinal);
            foreach (var name in new[] { "mode", "sound", "volume", "landing", "switchMotion", "appearance" })
                if (selected.ContainsKey(name)) fields.Add(name);
            if (fields.Count == 0) return null;
            object value;
            if (selected.TryGetValue("mode", out value) && ("off".Equals(value) || "trace".Equals(value))) {
                fields.Add("sound");
                fields.Add("volume");
            }
            if (selected.TryGetValue("sound", out value) && Object.Equals(value, false)) fields.Add("volume");
            var other = ReadSetup(mode, edition);
            if (other.Prior == null) return null;
            var rows = new List<string>(other.History) { other.Prior };
            var kept = new List<string>();
            bool changed = false;
            foreach (var row in rows) {
                var patch = json.Deserialize<Dictionary<string,object>>(row.Substring(35));
                if (patch == null || patch.Count == 0) throw new InvalidDataException(InvalidSetup);
                bool removed = false;
                foreach (var name in fields) removed |= patch.Remove(name);
                if (!removed) {
                    kept.Add(row);
                    continue;
                }
                changed = true;
                if (patch.Count != 0) kept.Add(CheckTicket(row.Substring(0, 35) + json.Serialize(patch), edition));
            }
            if (!changed) return null;
            other.Payload = kept.Count == 0 ? null : kept[kept.Count - 1];
            if (kept.Count != 0) kept.RemoveAt(kept.Count - 1);
            other.History = kept;
            return other;
        }

        internal string Begin(string mode, bool trilingual, string preferences) {
            setup = null;
            if (!ValidMode(mode)) throw new InvalidDataException("无效的启动选择。");
            var edition = trilingual ? "t" : "e";
            var draft = ReadSetup(mode, edition);
            var prior = draft.Prior;
            var history = draft.History;
            var payload = String.IsNullOrEmpty(preferences) ? prior :
                CheckTicket(Guid.NewGuid().ToString("N") + "-" + edition + ":" + preferences, edition);
            if (prior != null && prior != payload) {
                if (history.Count >= MaxTickets - 1)
                    throw new InvalidDataException("请先正常打开叶脉，登录并应用已选的启动设置，再调整其他选项。");
                history.Add(prior);
            }
            draft.Payload = payload;
            if (payload != prior) draft.Other = Superseded(mode, trilingual ? "e" : "t", preferences);
            setup = draft;
            return payload;
        }

        internal string Dispatch(string single) {
            if (setup.History.Count == 0) return single;
            var batch = new List<string>(setup.History) { setup.Payload };
            return new JavaScriptSerializer().Serialize(batch);
        }

        static void StageSetup(List<ThemeFile> updates, Setup draft, string remaining) {
            draft.File.Data = Utf8.GetBytes(remaining ?? String.Empty);
            updates.Add(draft.File);
            var keepHistory = remaining != null && draft.History.Count != 0;
            if (keepHistory || draft.Earlier.Before != null) {
                draft.Earlier.Data = Utf8.GetBytes(keepHistory ?
                    remaining.Substring(0, 34) + "\n" + String.Join("\n", draft.History) : String.Empty);
                updates.Add(draft.Earlier);
            }
        }

        internal void Save(string mode, string meter, bool launched, bool pending) {
            // A draft belongs to one launch attempt, including a cancelled or failed attempt.
            var current = setup;
            setup = null;
            try {
                if (!ValidMode(mode) || !ValidMeter(meter) ||
                    (launched && current != null && current.Mode != mode))
                    throw new InvalidDataException("无效的启动选择。");
                var updates = new List<ThemeFile>();
                if (launched && current != null) {
                    var remaining = pending ? current.Payload : null;
                    if (remaining != current.Prior) StageSetup(updates, current, remaining);
                    if (current.Other != null) StageSetup(updates, current.Other, current.Other.Payload);
                }
                if (mode != Mode)
                    updates.Add(new ThemeFile(modePath) { Data = Encoding.ASCII.GetBytes(mode) });
                // Publish consent last so a rejected mode cannot enable a new query.
                if (meter != Meter)
                    updates.Add(new ThemeFile(consentPath) { Data = Encoding.ASCII.GetBytes(meter) });
                if (updates.Count != 0) {
                    Launcher.CheckPath(home);
                    Directory.CreateDirectory(home);
                    WorkspaceTheme.PublishAll(updates.ToArray());
                }
                Mode = mode;
                Meter = meter;
            } catch (Exception error) {
                throw new IOException("LV-SETTINGS 启动设置未能一起保存。" + ConsentSummary() + " " + error.Message, error);
            }
        }
    }
}
