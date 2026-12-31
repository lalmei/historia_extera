using System.Text.Json;

namespace HistoryEngine.Serialization;

/// <summary>
/// Reads parts of an export as it streams past, holding one row of it at a time.
/// </summary>
/// <remarks>
/// Continuing a history needs its events and its yearly series back, and nothing else the file
/// says. Reading the document whole would build every figure's page to throw it away.
/// </remarks>
internal sealed class WorldReader
{
    /// <summary>Takes one row, and answers whether to go on reading the file.</summary>
    /// <remarks>
    /// A section that is an object is one row; a section that is a list is a row for each item.
    /// </remarks>
    public delegate bool RowHandler(string section, ref Utf8JsonReader reader);

    private readonly Stream _stream;
    private readonly HashSet<string> _wanted;
    private readonly RowHandler _onRow;

    private byte[] _buffer = new byte[128 * 1024];
    private int _start;
    private int _end;
    private bool _final;
    private JsonReaderState _state;
    private string _section = string.Empty;

    private WorldReader(Stream stream, HashSet<string> wanted, RowHandler onRow)
    {
        _stream = stream;
        _wanted = wanted;
        _onRow = onRow;
    }

    public static void Read(string path, IEnumerable<string> sections, RowHandler onRow)
    {
        var wanted = new HashSet<string>(sections, StringComparer.Ordinal);
        using Stream stream = WorldFile.OpenRead(path, wanted);
        new WorldReader(stream, wanted, onRow).Run();
    }

    private void Run()
    {
        Fill();
        while (Pass()) Fill();
    }

    /// <summary>Reads what is buffered. Answers whether more of the file is needed.</summary>
    private bool Pass()
    {
        var reader = new Utf8JsonReader(_buffer.AsSpan(_start, _end - _start), _final, _state);

        while (true)
        {
            // Where to come back to if the next row is only partly here. A reader cannot be
            // rewound, but one can be started again from any point its state was taken at.
            long before = reader.BytesConsumed;
            JsonReaderState state = reader.CurrentState;

            if (!reader.Read()) return Suspend(reader.BytesConsumed, reader.CurrentState);

            if (reader.CurrentDepth == 1 && reader.TokenType == JsonTokenType.PropertyName)
            {
                _section = reader.GetString()!;
                continue;
            }

            bool row = reader.TokenType == JsonTokenType.StartObject
                && reader.CurrentDepth is 1 or 2
                && _wanted.Contains(_section);
            if (!row) continue;

            Utf8JsonReader probe = reader;
            if (!probe.TrySkip()) return Suspend(before, state);

            if (!_onRow(_section, ref reader)) return false;
        }
    }

    private bool Suspend(long consumed, JsonReaderState state)
    {
        _start += (int)consumed;
        _state = state;
        return !_final;
    }

    private void Fill()
    {
        int held = _end - _start;
        if (held == _buffer.Length) Array.Resize(ref _buffer, _buffer.Length * 2);
        else if (_start > 0) Buffer.BlockCopy(_buffer, _start, _buffer, 0, held);

        _start = 0;
        _end = held;

        int read = _stream.Read(_buffer, _end, _buffer.Length - _end);
        if (read == 0) _final = true;
        _end += read;
    }
}
