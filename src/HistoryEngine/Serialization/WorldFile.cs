using System.IO.Compression;
using System.Text;

namespace HistoryEngine.Serialization;

/// <summary>
/// Puts an export on disk and takes it back off: plain, gzipped, or compact.
/// </summary>
/// <remarks>
/// <para>A world is the same few hundred strings repeated, so it compresses to about a tenth of its
/// size with gzip — 272 MB of JSON for a millennium and a half becomes 30 MB. That is the
/// difference between a library of saved worlds and a full disk.</para>
///
/// <para><b>The path decides.</b> A file named <c>*.hxw</c> is written compact, see
/// <see cref="CompactWorld"/>, a third of the size again. One named <c>*.gz</c> is gzipped JSON;
/// anything else is plain JSON, so <c>grep</c> and <c>jq</c> still work on a world asked for as
/// <c>world.json</c>. Reading never trusts the name: it looks at the first bytes, so a renamed
/// file opens whichever it is.</para>
///
/// <para>gzip rather than zstd because the browser inflates gzip natively, through
/// <c>Content-Encoding</c> or <c>DecompressionStream</c>, and zstd would mean shipping a decoder
/// in the viewer. The bytes on disk are what the dev server serves, so one codec end to end.</para>
///
/// <para>Compression is a property of the file, never of the document:
/// <see cref="WorldExporter.Fingerprint"/> digests the canonical serialisation, and the schema
/// version does not change.</para>
/// </remarks>
public static class WorldFile
{
    /// <summary>The extension that asks for a compressed file.</summary>
    public const string CompressedExtension = ".gz";

    /// <summary>The extension that asks for the compact form.</summary>
    public const string CompactExtension = ".hxw";

    /// <summary>Whether a world written to <paramref name="path"/> is gzipped, as a compact one is too.</summary>
    public static bool IsCompressed(string path) =>
        path.EndsWith(CompressedExtension, StringComparison.OrdinalIgnoreCase) || IsCompact(path);

    /// <summary>Whether a world written to <paramref name="path"/> is written as columns.</summary>
    public static bool IsCompact(string path) =>
        path.EndsWith(CompactExtension, StringComparison.OrdinalIgnoreCase);

    /// <summary>Writes <paramref name="json"/> to <paramref name="path"/> and returns the bytes written.</summary>
    public static long Write(string path, string json) =>
        Write(path, CompressionLevel.SmallestSize, stream =>
        {
            using var writer = new StreamWriter(
                stream, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false), leaveOpen: true);
            writer.Write(json);
        }).FileBytes;

    /// <summary>
    /// Streams an export to disk without ever holding the document.
    /// </summary>
    /// <param name="onBytes">Told how much JSON has been written so far, for a progress display.</param>
    public static WrittenFile Write(
        string path, WorldExport export, bool readable = false, Action<long>? onBytes = null) =>
        Write(
            path,
            CompressionLevel.SmallestSize,
            stream => WorldExporter.WriteJson(stream, export, readable),
            onBytes);

    /// <summary>
    /// Writes beside the destination and then takes its name.
    /// </summary>
    /// <remarks>
    /// So a run that is killed while saving leaves the previous file as it was, rather than the
    /// first half of a new one under a name the library will offer to open.
    /// </remarks>
    internal static WrittenFile Write(
        string path, CompressionLevel level, Action<Stream> body, Action<long>? onBytes = null)
    {
        UnnamedFile written = WriteBeside(path, level, body, onBytes);
        written.TakeName();
        return written.Size;
    }

    /// <summary>The first half of that: the file is whole, and still under a name nobody opens.</summary>
    internal static UnnamedFile WriteBeside(
        string path, CompressionLevel level, Action<Stream> body, Action<long>? onBytes = null)
    {
        string partial = path + ".partial";
        long bytes;
        try
        {
            using (FileStream file = File.Create(partial))
            using (Stream packed = IsCompressed(path) ? new GZipStream(file, level) : file)
            using (CompactWorldWriter? columns = IsCompact(path) ? new CompactWorldWriter(packed) : null)
            using (var handedOver = new HandedOverStream(columns ?? packed))
            using (var counted = new CountingStream(handedOver, onBytes))
            {
                body(counted);
                bytes = counted.Written;
                handedOver.Finish();
                columns?.Finish();
            }
        }
        catch
        {
            File.Delete(partial);
            throw;
        }

        return new UnnamedFile(partial, path, new WrittenFile(bytes, new FileInfo(partial).Length));
    }

    /// <summary>
    /// Writes the world in one file to another, in the form the new name asks for. The folder of
    /// the new one is made if it is not there.
    /// </summary>
    public static WrittenFile Convert(string from, string to, Action<long>? onBytes = null)
    {
        string? directory = Path.GetDirectoryName(Path.GetFullPath(to));
        if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
        return Write(
            to,
            CompressionLevel.SmallestSize,
            stream =>
            {
                using Stream json = OpenRead(from);
                json.CopyTo(stream);
            },
            onBytes);
    }

    /// <summary>Reads a world file as JSON text, whichever form it is in.</summary>
    public static string Read(string path)
    {
        using var reader = new StreamReader(OpenRead(path), Encoding.UTF8);
        return reader.ReadToEnd();
    }

    /// <summary>Opens a file as the bytes of its JSON, whichever form it is in.</summary>
    /// <param name="wanted">
    /// The sections the caller will look at. A compact file gives back only those; any other is
    /// read as it stands.
    /// </param>
    public static Stream OpenRead(string path, IReadOnlySet<string>? wanted = null) =>
        OpenRead(File.OpenRead(path), wanted);

    /// <summary>The same for a file already open, which is closed with the stream this returns.</summary>
    public static Stream OpenRead(FileStream file, IReadOnlySet<string>? wanted = null)
    {
        if (!IsGzip(file)) return file;

        var inflated = new GZipStream(file, CompressionMode.Decompress);
        Span<byte> opening = stackalloc byte[CompactWorld.Magic.Length];
        int have = 0;
        while (have < opening.Length)
        {
            int read = inflated.Read(opening[have..]);
            if (read == 0) break;
            have += read;
        }

        // Started over rather than put back in front: four bytes in, there is nothing to lose.
        file.Position = 0;
        inflated = new GZipStream(file, CompressionMode.Decompress);
        return opening[..3].SequenceEqual(CompactWorld.Magic[..3]) ? new CompactWorldReader(inflated, wanted) : inflated;
    }

    /// <summary>Peeks the two-byte gzip signature and rewinds.</summary>
    private static bool IsGzip(FileStream file)
    {
        Span<byte> magic = stackalloc byte[2];
        int read = file.Read(magic);
        file.Position = 0;
        return read == 2 && magic[0] == 0x1f && magic[1] == 0x8b;
    }

    /// <summary>Passes bytes on and keeps count of them.</summary>
    private sealed class CountingStream : Stream
    {
        private readonly Stream _inner;
        private readonly Action<long>? _onBytes;

        public CountingStream(Stream inner, Action<long>? onBytes)
        {
            _inner = inner;
            _onBytes = onBytes;
        }

        public long Written { get; private set; }

        public override bool CanRead => false;

        public override bool CanSeek => false;

        public override bool CanWrite => true;

        public override long Length => Written;

        public override long Position
        {
            get => Written;
            set => throw new NotSupportedException();
        }

        public override void Write(byte[] buffer, int offset, int count) =>
            Write(buffer.AsSpan(offset, count));

        public override void Write(ReadOnlySpan<byte> buffer)
        {
            _inner.Write(buffer);
            Written += buffer.Length;
            _onBytes?.Invoke(Written);
        }

        public override void WriteByte(byte value)
        {
            _inner.WriteByte(value);
            Written++;
            _onBytes?.Invoke(Written);
        }

        public override void Flush() => _inner.Flush();

        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();
    }
}

/// <summary>A file written whole beside the one it will replace.</summary>
internal readonly record struct UnnamedFile(string Partial, string Path, WrittenFile Size)
{
    public void TakeName() => File.Move(Partial, Path, overwrite: true);

    public void Drop() => File.Delete(Partial);
}

/// <summary>What a write came to: the document's own size, and what it takes on disk.</summary>
public readonly record struct WrittenFile(long DocumentBytes, long FileBytes);
