using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using HistoryEngine.Core;

namespace HistoryEngine.Terrain;

/// <summary>
/// One stretch of river, as a list of points in the direction of the water.
/// </summary>
/// <remarks>
/// <para>Whole numbers from 0 to <see cref="Full"/>. A position runs from the first addressable
/// coordinate of the map to the last, as the columns and rows of a raster do. A width is relative
/// to the widest river of the source, and grows as the square root of the discharge.</para>
///
/// <para>Two stretches meet where they share a point exactly.</para>
/// </remarks>
public sealed class RiverLine
{
    /// <summary>The far edge of the map, and the width of the widest river.</summary>
    public const int Full = 65535;

    private readonly ushort[] _values;

    /// <param name="values">Position across, position down and width of each point, in turn.</param>
    public RiverLine(ushort[] values)
    {
        if (values.Length < 6 || values.Length % 3 != 0)
        {
            throw new FormatException("a river line holds x, z and width for at least two points");
        }

        _values = values;
    }

    public int Count => _values.Length / 3;

    public int X(int point) => _values[point * 3];

    public int Z(int point) => _values[(point * 3) + 1];

    public int Width(int point) => _values[(point * 3) + 2];

    internal ReadOnlySpan<ushort> Values => _values;
}

/// <summary>Reads the name of the river file, written alone or as a layer with a <c>file</c>.</summary>
internal sealed class RiverFileName : JsonConverter<string?>
{
    public override string? Read(ref Utf8JsonReader reader, Type type, JsonSerializerOptions options)
    {
        if (reader.TokenType == JsonTokenType.String) return reader.GetString();

        using JsonDocument layer = JsonDocument.ParseValue(ref reader);
        if (layer.RootElement.ValueKind == JsonValueKind.Object)
        {
            foreach (JsonProperty property in layer.RootElement.EnumerateObject())
            {
                if (property.Name.Equals("file", StringComparison.OrdinalIgnoreCase)
                    && property.Value.ValueKind == JsonValueKind.String)
                {
                    return property.Value.GetString();
                }
            }
        }

        throw new JsonException("The 'rivers' layer has no 'file'.");
    }

    public override void Write(Utf8JsonWriter writer, string? value, JsonSerializerOptions options) =>
        writer.WriteStringValue(value);
}

/// <summary>
/// Reads and writes the file of river lines a terrain manifest names:
/// <c>{"lines": [[x, z, width, x, z, width, ...], ...]}</c>.
/// </summary>
/// <remarks>
/// It also reads <c>{"reaches": [[u, v, flow, u, v, flow, ...], ...]}</c>, the form of the original project:
/// positions as fractions of the map from its north-west corner, and flows in cubic metres a second.
/// </remarks>
public static class RiverLineFile
{
    public static IReadOnlyList<RiverLine> Read(byte[] bytes, string path)
    {
        try
        {
            using JsonDocument document = JsonDocument.Parse(bytes);
            var lines = new List<RiverLine>();
            if (document.RootElement.TryGetProperty("reaches", out JsonElement reaches)) return OfFlows(reaches);

            foreach (JsonElement line in document.RootElement.GetProperty("lines").EnumerateArray())
            {
                var values = new ushort[line.GetArrayLength()];
                int at = 0;
                foreach (JsonElement value in line.EnumerateArray()) values[at++] = value.GetUInt16();
                lines.Add(new RiverLine(values));
            }

            return lines;
        }
        catch (Exception ex) when (
            ex is JsonException or FormatException or KeyNotFoundException or InvalidOperationException)
        {
            throw new FormatException($"{path} ('rivers' layer): {ex.Message}", ex);
        }
    }

    /// <summary>Lines given by their flow. The greatest flow of them all has the full width.</summary>
    private static IReadOnlyList<RiverLine> OfFlows(JsonElement reaches)
    {
        var given = new List<double[]>();
        double most = 0.0;

        foreach (JsonElement reach in reaches.EnumerateArray())
        {
            var values = new double[reach.GetArrayLength()];
            int at = 0;
            foreach (JsonElement value in reach.EnumerateArray())
            {
                double number = value.GetDouble();
                bool flow = at % 3 == 2;
                if (!double.IsFinite(number) || (flow ? number <= 0.0 : number is < 0.0 or > 1.0))
                {
                    throw new FormatException("a river point lies off the map or carries no water");
                }

                if (flow) most = Math.Max(most, number);
                values[at++] = number;
            }

            given.Add(values);
        }

        var lines = new List<RiverLine>(given.Count);
        foreach (double[] values in given)
        {
            var whole = new ushort[values.Length];
            for (int i = 0; i < whole.Length; i++)
            {
                double share = i % 3 == 2 ? DetMath.Sqrt(values[i] / most) : values[i];
                whole[i] = (ushort)((share * RiverLine.Full) + 0.5);
            }

            lines.Add(new RiverLine(whole));
        }

        return lines;
    }

    public static byte[] Write(IReadOnlyList<RiverLine> lines)
    {
        var json = new StringBuilder("{\"lines\":[");

        for (int i = 0; i < lines.Count; i++)
        {
            json.Append(i == 0 ? "\n[" : ",\n[");
            ReadOnlySpan<ushort> values = lines[i].Values;
            for (int k = 0; k < values.Length; k++)
            {
                if (k > 0) json.Append(',');
                json.Append((int)values[k]);
            }

            json.Append(']');
        }

        return Encoding.ASCII.GetBytes(json.Append("\n]}\n").ToString());
    }
}
