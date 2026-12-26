using System.Text.Json;
using System.Text.Json.Serialization;

namespace HistoryEngine.Peoples;

/// <summary>What becomes of those who already lived on the land and founded no realm.</summary>
public enum EarlierPeople
{
    /// <summary>They are told, and nothing comes of them.</summary>
    Remain,

    /// <summary>They join whichever realm takes the country they live in, and the chronicle says so.</summary>
    Absorbed,
}

/// <summary>The <c>origins</c> of a pack: which file to start from, and what to make of the others.</summary>
public sealed record AuthoredOrigins
{
    /// <summary>What <c>viewer/dev/find-origins.mjs</c> wrote, within the pack.</summary>
    public string? File { get; init; }

    /// <summary>How many of the other populations become small realms of their own.</summary>
    public int Realms { get; init; } = 3;

    public EarlierPeople Rest { get; init; } = EarlierPeople.Absorbed;

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }
}

/// <summary>What most people of a place live on.</summary>
public enum WayOfLife
{
    Gathering,
    Herding,
    Farming,
}

/// <param name="Before">Years before the history begins when it became distinct from its parent.</param>
/// <param name="X">Where, from 0 at the west edge of the map to 1.</param>
/// <param name="Skill">What it did better than those it came from.</param>
public sealed record AncientCulture(int Id, int? Parent, int Before, double X, double Z, string Skill);

/// <param name="Since">Years before the history begins since when it has been lived in without a break.</param>
public sealed record AncientPlace(
    double X, double Z, int People, int Villages, WayOfLife Life, int Culture, int Since);

/// <param name="Practice"><c>crops</c> or <c>herds</c>.</param>
public sealed record AncientHearth(string Practice, int Before, int Culture, double X, double Z);

public sealed record AncientEra(string Id, int From, int To);

public sealed record AncientCell(double X, double Z);

/// <summary>
/// Who lived where when the history begins, and whom they came from.
/// </summary>
/// <remarks>
/// Made outside the engine, by a model that uses floating-point maths freely, and read like terrain:
/// as an input known by its bytes. A machine that rounds differently writes another file, and never
/// silently another history.
/// </remarks>
public sealed record Prehistory
{
    public const int CurrentFormat = 1;

    public int Format { get; init; }

    public long Seed { get; init; }

    /// <summary>Digest of the planet it was run on.</summary>
    public string? Planet { get; init; }

    public IReadOnlyList<AncientEra> Eras { get; init; } = Array.Empty<AncientEra>();

    /// <summary>Size of one place on the map.</summary>
    public AncientCell Cell { get; init; } = new(0.0, 0.0);

    /// <summary>By ascending id. A parent always comes before its descendants.</summary>
    public IReadOnlyList<AncientCulture> Cultures { get; init; } = Array.Empty<AncientCulture>();

    public IReadOnlyList<AncientPlace> Places { get; init; } = Array.Empty<AncientPlace>();

    public IReadOnlyList<AncientHearth> Hearths { get; init; } = Array.Empty<AncientHearth>();

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }

    public AncientCulture? Culture(int id)
    {
        int low = 0, high = Cultures.Count - 1;
        while (low <= high)
        {
            int middle = (low + high) / 2;
            if (Cultures[middle].Id == id) return Cultures[middle];
            if (Cultures[middle].Id < id) low = middle + 1;
            else high = middle - 1;
        }

        return null;
    }

    /// <summary>A culture and those it came from, latest first.</summary>
    public IReadOnlyList<AncientCulture> Line(int culture)
    {
        var line = new List<AncientCulture>();
        for (AncientCulture? at = Culture(culture); at is not null; at = at.Parent is { } id ? Culture(id) : null)
        {
            line.Add(at);
        }

        return line;
    }

    /// <summary>
    /// How long before the history two cultures parted, or null when they never had a common ancestor.
    /// </summary>
    public int? Parted(int one, int other)
    {
        IReadOnlyList<AncientCulture> mine = Line(one), theirs = Line(other);
        for (int i = 0; i < mine.Count; i++)
        {
            for (int j = 0; j < theirs.Count; j++)
            {
                if (mine[i].Id != theirs[j].Id) continue;
                if (i == 0 && j == 0) return 0;

                // The later branch is when the last thing they shared ended.
                int left = i == 0 ? 0 : mine[i - 1].Before, right = j == 0 ? 0 : theirs[j - 1].Before;
                return Math.Max(left, right);
            }
        }

        return null;
    }

    /// <summary>Checks what the simulation relies on.</summary>
    internal void Validate(string file)
    {
        if (Format != CurrentFormat) throw Fault(file, $"format: expected {CurrentFormat}, found {Format}");
        PeoplePack.Known(Unknown, file);
        if (Places.Count == 0) throw Fault(file, "places: nobody lives there");
        if (!(Cell.X > 0.0 && Cell.Z > 0.0)) throw Fault(file, "cell: needs a size");

        for (int i = 0; i < Cultures.Count; i++)
        {
            AncientCulture culture = Cultures[i];
            if (i > 0 && culture.Id <= Cultures[i - 1].Id) throw Fault(file, "cultures: must be in order of id");
            if (culture.Before < 0 || !Within(culture.X) || !Within(culture.Z))
            {
                throw Fault(file, $"culture {culture.Id}: has an impossible date or place");
            }

            if (culture.Parent is { } parent && (parent >= culture.Id || Culture(parent) is null))
            {
                throw Fault(file, $"culture {culture.Id}: no earlier culture {parent}");
            }
        }

        foreach (AncientPlace place in Places)
        {
            if (place.People <= 0 || place.Villages < 0 || place.Since < 0 || !Within(place.X) || !Within(place.Z)
                || Culture(place.Culture) is null)
            {
                throw Fault(file, $"the place at {place.X}, {place.Z} has an impossible value");
            }
        }
    }

    private static bool Within(double value) => value >= 0.0 && value <= 1.0;

    private static PeoplePackException Fault(string file, string problem) => new($"{file}: {problem}");
}
