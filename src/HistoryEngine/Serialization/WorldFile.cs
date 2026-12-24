using System.IO.Compression;
using System.Text;

namespace HistoryEngine.Serialization;

/// <summary>
/// Puts an export on disk and takes it back off, plain or gzipped.
/// </summary>
/// <remarks>
/// <para>A world is the same few hundred strings repeated, so it compresses to about a tenth of its
/// size with gzip — 272 MB of JSON for a millennium and a half becomes 30 MB. That is the
/// difference between a library of saved worlds and a full disk.</para>
///
/// <para><b>The path decides.</b> A file named <c>*.gz</c> is written gzipped; anything else is
/// written as plain JSON, so <c>grep</c> and <c>jq</c> still work on a world asked for as
/// <c>world.json</c>. Reading never trusts the name: it looks for the gzip magic bytes, so a
/// renamed file opens either way.</para>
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

    /// <summary>Whether a world written to <paramref name="path"/> is gzipped.</summary>
    public static bool IsCompressed(string path) =>
        path.EndsWith(CompressedExtension, StringComparison.OrdinalIgnoreCase);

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
        string partial = path + ".partial";
        long bytes;
        try
        {
            using (FileStream file = File.Create(partial))
            using (Stream packed = IsCompressed(path) ? new GZipStream(file, level) : file)
            using (var counted = new CountingStream(packed, onBytes))
            {
                body(counted);
                bytes = counted.Written;
            }

            File.Move(partial, path, overwrite: true);
        }
        catch
        {
            File.Delete(partial);
            throw;
        }

        return new WrittenFile(bytes, new FileInfo(path).Length);
    }

    /// <summary>Reads a world file as JSON text, inflating it when it is gzipped.</summary>
    public static string Read(string path)
    {
        using var reader = new StreamReader(OpenRead(path), Encoding.UTF8);
        return reader.ReadToEnd();
    }

    /// <summary>Opens a file for reading, inflating it when it is gzipped.</summary>
    internal static Stream OpenRead(string path)
    {
        FileStream file = File.OpenRead(path);
        return IsGzip(file) ? new GZipStream(file, CompressionMode.Decompress) : file;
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

        public override void Flush() => _inner.Flush();

        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();
    }
}

/// <summary>What a write came to: the document's own size, and what it takes on disk.</summary>
public readonly record struct WrittenFile(long DocumentBytes, long FileBytes);
