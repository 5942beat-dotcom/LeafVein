// Operator tool only. Never compile this into a launcher or distribute a key backup.
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Security;
using System.Security.Cryptography;
using System.Text;

namespace LeafVein.Release {
    public static class UpdateKey {
        public const string Name = "LeafVein.Codex.Updates.v1";

        public static CngKey Open() {
            var key = CngKey.Open(Name, CngProvider.MicrosoftSoftwareKeyStorageProvider,
                                  CngKeyOpenOptions.None);
            try {
                if (key.IsMachineKey || key.IsEphemeral || key.KeyName != Name ||
                    key.Algorithm != CngAlgorithm.Rsa || key.KeySize != 3072 ||
                    key.KeyUsage != CngKeyUsages.Signing || key.ExportPolicy != CngExportPolicies.AllowExport)
                    throw new CryptographicException("Unexpected release key or storage policy.");
                return key;
            } catch { key.Dispose(); throw; }
        }

        public static string Check(RSA key, byte[] pin) {
            var xml = key.ToXmlString(false);
            if (key.KeySize != 3072 || !Encoding.ASCII.GetBytes(xml).AsSpan().SequenceEqual(pin))
                throw new CryptographicException("The key does not match the pinned public key.");
            using var verifier = RSA.Create();
            verifier.FromXmlString(xml);
            var proof = Encoding.ASCII.GetBytes("LeafVein local key check\0" +
                                                Convert.ToHexString(RandomNumberGenerator.GetBytes(32)));
            var signature = key.SignData(proof, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
            if (!verifier.VerifyData(proof, signature, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1))
                throw new CryptographicException("Key check failed.");
            return Convert.ToHexString(SHA256.HashData(pin));
        }

        // Work on a short-lived character buffer. No password parameters in the shell history.
        private static char[] Characters(SecureString input) {
            IntPtr p = Marshal.SecureStringToGlobalAllocUnicode(input);
            try {
                var result = new char[input.Length];
                Marshal.Copy(p, result, 0, result.Length);
                return result;
            } finally { Marshal.ZeroFreeGlobalAllocUnicode(p); }
        }

        private static RSA Decode(byte[] bytes, char[] password, byte[] pin) {
            var rsa = RSA.Create();
            try {
                rsa.ImportEncryptedPkcs8PrivateKey(password, bytes, out int read);
                if (read != bytes.Length) throw new InvalidDataException("Unexpected trailing backup data.");
                Check(rsa, pin);
                return rsa;
            } catch { rsa.Dispose(); throw; }
        }

        public static RSA FromBackup(string path, SecureString password, byte[] pin) {
            var info = new FileInfo(path);
            if (info.Length < 1 || info.Length > 65536) throw new InvalidDataException("Invalid backup size.");
            char[] chars = Characters(password);
            try { return Decode(File.ReadAllBytes(path), chars, pin); }
            finally { Array.Clear(chars, 0, chars.Length); }
        }

        public static void Backup(RSACng source, SecureString password, SecureString repeat,
                                  byte[] pin, string path) {
            Check(source, pin);
            if (source.Key.ExportPolicy != CngExportPolicies.AllowExport)
                throw new CryptographicException("Unexpected key export policy.");
            if (password.Length < 16) throw new ArgumentException("Use at least 16 characters.");
            char[] chars = Characters(password);
            try {
                char[] other = Characters(repeat);
                try {
                    if (!chars.AsSpan().SequenceEqual(other)) throw new ArgumentException("Passwords differ.");
                } finally { Array.Clear(other, 0, other.Length); }
                var settings = new PbeParameters(PbeEncryptionAlgorithm.Aes256Cbc, HashAlgorithmName.SHA256, 600000);
                var encrypted = source.ExportEncryptedPkcs8PrivateKey(chars, settings);
                using (Decode(encrypted, chars, pin)) { }
                using (var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                    file.Write(encrypted, 0, encrypted.Length);
                    file.Flush(true);
                }
                using (FromBackup(path, password, pin)) { }
            } finally { Array.Clear(chars, 0, chars.Length); }
        }
    }
}
