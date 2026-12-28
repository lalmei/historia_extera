using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using HistoryEngine.Entities;
using HistoryEngine.Naming;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>A pack that cannot be read, with the people and the field at fault named.</summary>
public sealed class PeoplePackException : InvalidOperationException
{
    public PeoplePackException(string message, Exception? inner = null)
        : base(message, inner)
    {
    }
}

/// <summary>Where a people begins. Every field narrows the choice; none is required.</summary>
public sealed record AuthoredHomeland
{
    public IReadOnlyList<Biome> Biomes { get; init; } = Array.Empty<Biome>();

    /// <summary>Wanted share of the way from the north edge to the south edge, as [from, to].</summary>
    public IReadOnlyList<double>? Latitude { get; init; }

    public bool? Coastal { get; init; }

    public bool? River { get; init; }

    /// <summary>An exact position, in world units. Overrides the rest.</summary>
    public int? X { get; init; }

    public int? Z { get; init; }

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }
}

/// <summary>A people's language: a name list of its own, or a blend of the built-in families.</summary>
public sealed record AuthoredLanguage
{
    /// <summary>Corpus file, relative to the pack.</summary>
    public string? Names { get; init; }

    /// <summary>Whether listed names are handed out as written, or only teach the style.</summary>
    public LanguageUse Use { get; init; } = LanguageUse.ListFirst;

    public IReadOnlyList<string> Blend { get; init; } = Array.Empty<string>();

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }
}

public enum LanguageUse
{
    /// <summary>Listed names as written, topped up in the same style when there are few.</summary>
    ListFirst = 0,

    /// <summary>The list teaches the style; every name is invented.</summary>
    StyleOnly = 1,

    /// <summary>
    /// People only ever bear a listed name, however short the list. For a language whose names have
    /// rules an imitation of their sound would break.
    /// </summary>
    ListOnly = 2,
}

/// <summary>The six dials, each optional. One left out is rolled.</summary>
public sealed record AuthoredValues
{
    public double? Aggression { get; init; }

    public double? Expansionism { get; init; }

    public double? Piety { get; init; }

    public double? Tradition { get; init; }

    public double? Mercantile { get; init; }

    public double? Learning { get; init; }

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }

    public CultureValues Over(CultureValues rolled) => new(
        Aggression ?? rolled.Aggression,
        Expansionism ?? rolled.Expansionism,
        Piety ?? rolled.Piety,
        Tradition ?? rolled.Tradition,
        Mercantile ?? rolled.Mercantile,
        Learning ?? rolled.Learning);
}

/// <summary>A people's first faith. Fields left out are rolled as for any faith.</summary>
public sealed record AuthoredFaith
{
    public string? Name { get; init; }

    public DeityStructure? Deity { get; init; }

    public Afterlife? Afterlife { get; init; }

    public SoulDoctrine? Soul { get; init; }

    public AuthorityType? Authority { get; init; }

    public ClergyAdmission? Clergy { get; init; }

    public bool? CelibateClergy { get; init; }

    public WealthPractice? Wealth { get; init; }

    public DogmaEmphasis? Dogma { get; init; }

    public PrayerCadence? Prayer { get; init; }

    public DietaryRule? Diet { get; init; }

    public DressCode? Dress { get; init; }

    public FestivalSeason? Festival { get; init; }

    public double? Fervour { get; init; }

    public double? Zealotry { get; init; }

    public double? Tolerance { get; init; }

    /// <summary>Its gods, as the author names and describes them.</summary>
    public IReadOnlyList<CanonGod> Gods { get; init; } = Array.Empty<CanonGod>();

    /// <summary>What it holds and does, in the author's words. Books of the faith quote these.</summary>
    public IReadOnlyList<CanonBelief> Beliefs { get; init; } = Array.Empty<CanonBelief>();

    /// <summary>Its holy places. Left out, the engine builds some; an empty list means it has none.</summary>
    public IReadOnlyList<CanonPlace>? Places { get; init; }

    /// <summary>The one faith of this people from first to last, held by nobody else.</summary>
    public bool Only { get; init; }

    /// <summary>False for a people without priests.</summary>
    public bool Priests { get; init; } = true;

    /// <summary>The ruler is the high priest.</summary>
    public bool RulerLeads { get; init; }

    internal FaithCanon Canon() => new()
    {
        Gods = Gods, Beliefs = Beliefs, Places = Places, Only = Only, Priests = Priests, RulerLeads = RulerLeads,
    };

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }

    public FaithCharacter Over(FaithCharacter rolled) => rolled with
    {
        Deity = Deity ?? rolled.Deity,
        Afterlife = Afterlife ?? rolled.Afterlife,
        Soul = Soul ?? rolled.Soul,
        Authority = Authority ?? rolled.Authority,
        Clergy = Clergy ?? rolled.Clergy,
        CelibateClergy = CelibateClergy ?? rolled.CelibateClergy,
        Wealth = Wealth ?? rolled.Wealth,
        Dogma = Dogma ?? rolled.Dogma,
        Prayer = Prayer ?? rolled.Prayer,
        Diet = Diet ?? rolled.Diet,
        Dress = Dress ?? rolled.Dress,
        Festival = Festival ?? rolled.Festival,
        Fervour = Fervour ?? rolled.Fervour,
        Zealotry = Zealotry ?? rolled.Zealotry,
        Tolerance = Tolerance ?? rolled.Tolerance,
    };
}

/// <summary>One people as its author wrote it down.</summary>
public sealed record AuthoredPeople
{
    /// <summary>Handle used inside the pack. Never shown.</summary>
    public string Id { get; init; } = string.Empty;

    public string Name { get; init; } = string.Empty;

    /// <summary>Years before the end of the run at which it appears. Absent means the first year.</summary>
    public int? Appears { get; init; }

    /// <summary>Marks a people whose text is not final. Shown, never read by the simulation.</summary>
    public bool Provisional { get; init; }

    public AuthoredLanguage? Language { get; init; }

    public GovernmentForm? Government { get; init; }

    public SuccessionLaw? Succession { get; init; }

    /// <summary>Years a ruler serves, or zero for life. Absent means what the government implies.</summary>
    public int? TermYears { get; init; }

    public CultureTitles? Titles { get; init; }

    public AuthoredValues? Values { get; init; }

    public AuthoredHomeland? Homeland { get; init; }

    public string? Capital { get; init; }

    /// <summary>What the capital is known for. Left out, the engine decides from the ground it stands on.</summary>
    public SettlementSpecialization? CapitalKnownFor { get; init; }

    /// <summary>How it lives. Read only with <see cref="WorldFeatures.Nomads"/>. Left out, it lives in towns.</summary>
    public PeopleWay? Way { get; init; }

    /// <summary>Names for its houses, handed out in order as houses are raised.</summary>
    public IReadOnlyList<string> Houses { get; init; } = Array.Empty<string>();

    public AuthoredFaith? Faith { get; init; }

    /// <summary>Free text. Never read by the simulation.</summary>
    public string? Note { get; init; }

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }

    /// <summary>The parsed name list, when <see cref="AuthoredLanguage.Names"/> gives one.</summary>
    [JsonIgnore]
    public NameCorpus? Corpus { get; init; }

    /// <summary>What its author wrote of its past, when the pack has a file for it.</summary>
    [JsonIgnore]
    public AuthoredHistory? History { get; init; }
}

/// <summary>How the world ends in the last year of the run, when it does.</summary>
public sealed record AuthoredEnding
{
    /// <summary>What it is called. Printed as the cause of every death and loss of that day.</summary>
    public string Name { get; init; } = string.Empty;

    /// <summary>The author's words, printed in the chronicle as they are.</summary>
    public string Text { get; init; } = string.Empty;

    /// <summary>Share of the recorded people who reached a boat, away from the coast.</summary>
    public double AtSea { get; init; } = 0.04;

    /// <summary>The same share in a region on the sea.</summary>
    public double AtSeaFromCoast { get; init; } = 0.2;

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }
}

/// <summary>How one people sees another when both exist. One-way.</summary>
public sealed record AuthoredRelation
{
    public string From { get; init; } = string.Empty;

    public string To { get; init; } = string.Empty;

    public double Opinion { get; init; }

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }
}

/// <summary>
/// The peoples an author supplies, read from a folder.
/// </summary>
/// <remarks>
/// <para><b>Strict on purpose.</b> A misspelt key that was quietly ignored would give a people a
/// rolled temperament its author believes they chose, and nothing in the finished world would say
/// so. Every problem therefore stops the run and names where it is.</para>
///
/// <para>Like a raster set, a pack is an input the seed does not cover, so it is identified by the
/// content of its files: see <see cref="Provenance"/> and
/// <see cref="WorldConfig.PeoplesSource"/>.</para>
/// </remarks>
public sealed record PeoplePack
{
    public const string FileName = "pack.json";

    /// <summary>A schedule kept in a file of its own, as the viewer's form saves it.</summary>
    public const string ScheduleName = "schedule.json";

    /// <summary>The trades kept in a file of their own, likewise.</summary>
    public const string TradesName = "trades.json";

    /// <summary>End of the name of a file holding one people's sheet, after the people's id.</summary>
    public const string SheetEnding = ".sheet.json";

    public const int CurrentFormat = 1;

    public int Format { get; init; }

    public string? Name { get; init; }

    /// <summary>How many rolled peoples share the world. None unless asked for.</summary>
    public int Others { get; init; }

    public IReadOnlyList<AuthoredPeople> Peoples { get; init; } = Array.Empty<AuthoredPeople>();

    public IReadOnlyList<AuthoredRelation> Relations { get; init; } = Array.Empty<AuthoredRelation>();

    /// <summary>The first eras this history grows out of, when there are any.</summary>
    public AuthoredOrigins? Origins { get; init; }

    /// <summary>The day the world ends, in the last year. Left out, the history simply stops.</summary>
    public AuthoredEnding? Ending { get; init; }

    /// <summary>What the author changes in the trades of the towns.</summary>
    public AuthoredTrades? Trades { get; init; }

    [JsonIgnore]
    public Prehistory? Before { get; init; }

    /// <summary>What the author asks to happen between peoples, or to one, at given dates.</summary>
    public IReadOnlyList<AuthoredInstruction> Schedule { get; init; } = Array.Empty<AuthoredInstruction>();

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }

    /// <summary>First date a branch changes, when the pack was read with one.</summary>
    [JsonIgnore]
    public int? BranchesAt { get; init; }

    /// <summary>Digest of the pack file, of every name list and history it uses, and of the branch.</summary>
    [JsonIgnore]
    public string Digest { get; init; } = string.Empty;

    [JsonIgnore]
    public string Provenance => "pack:" + Digest;

    private static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
        Converters = { new JsonStringEnumConverter(namingPolicy: null, allowIntegerValues: false) },
    };

    /// <summary>The first eras are written by a program, in lower case.</summary>
    private static readonly JsonSerializerOptions OriginsOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false) },
    };

    /// <summary>Reads and checks the pack in <paramref name="folder"/>.</summary>
    /// <param name="branch">
    /// A file holding a list of instructions to add to the schedule. One that bears the id of an
    /// instruction of the pack takes its place.
    /// </param>
    public static PeoplePack Load(string folder, string? branch = null)
    {
        string root = Path.GetFullPath(folder);
        string file = Path.Combine(root, FileName);
        if (!File.Exists(file)) throw new PeoplePackException($"no {FileName} in '{folder}'");

        byte[] bytes = File.ReadAllBytes(file);
        PeoplePack pack;
        try
        {
            pack = JsonSerializer.Deserialize<PeoplePack>(WithoutMark(bytes), Options)
                ?? throw new PeoplePackException($"{FileName} is empty");
        }
        catch (JsonException ex)
        {
            throw new PeoplePackException($"{FileName}, {ex.Path ?? "$"}: {ex.Message}", ex);
        }

        using IncrementalHash hasher = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        Feed(hasher, bytes);

        var peoples = new List<AuthoredPeople>(pack.Peoples.Count);
        foreach (AuthoredPeople people in WithSheets(pack.Peoples, root, hasher))
        {
            peoples.Add(WithCorpus(people, root, hasher));
        }

        ReadHistories(peoples, root, hasher);

        pack = WithSchedule(pack, root, hasher);
        pack = WithTrades(pack, root, hasher);
        pack = WithAdopted(pack, peoples, root, hasher);
        pack = WithOrigins(pack, root, hasher);
        if (branch is not null) pack = WithBranch(pack, branch, hasher);

        string digest = Convert.ToHexString(hasher.GetCurrentHash()).ToLowerInvariant()[..16];
        PeoplePack read = pack with { Peoples = peoples, Digest = digest };
        read.Validate();
        return read;
    }

    /// <summary>
    /// Takes each people that has a sheet of its own from there, in place of what the pack says of it. A
    /// sheet for a people the pack does not have adds that people after the others.
    /// </summary>
    private static List<AuthoredPeople> WithSheets(
        IReadOnlyList<AuthoredPeople> written, string root, IncrementalHash hasher)
    {
        var peoples = new List<AuthoredPeople>(written);
        string[] files = Directory.GetFiles(root, "*" + SheetEnding);
        Array.Sort(files, StringComparer.Ordinal);
        foreach (string file in files)
        {
            byte[] bytes = File.ReadAllBytes(file);
            Feed(hasher, bytes);

            string name = Path.GetFileName(file);
            AuthoredPeople sheet;
            try
            {
                sheet = JsonSerializer.Deserialize<AuthoredPeople>(WithoutMark(bytes), Options)
                    ?? throw new PeoplePackException($"{name} is empty");
            }
            catch (JsonException ex)
            {
                throw new PeoplePackException($"{name}, {ex.Path ?? "$"}: {ex.Message}", ex);
            }

            if (sheet.Id + SheetEnding != name)
            {
                throw new PeoplePackException($"{name}: 'id' must be '{name[..^SheetEnding.Length]}'");
            }

            int place = peoples.FindIndex(people => people.Id == sheet.Id);
            if (place < 0) peoples.Add(sheet);
            else peoples[place] = sheet;
        }

        return peoples;
    }

    /// <summary>Takes the schedule from its own file, when there is one, in place of the pack's.</summary>
    /// <remarks>
    /// In place of it rather than on top: the form shows the whole schedule, so what was removed there has
    /// to be gone. The pack's own list is left as it is and returns when the file is deleted.
    /// </remarks>
    private static PeoplePack WithSchedule(PeoplePack pack, string root, IncrementalHash hasher)
    {
        string file = Path.Combine(root, ScheduleName);
        return File.Exists(file) ? pack with { Schedule = ReadSchedule(file, ScheduleName, hasher) } : pack;
    }

    /// <summary>Takes the trades from their own file, when there is one, in place of the pack's.</summary>
    private static PeoplePack WithTrades(PeoplePack pack, string root, IncrementalHash hasher)
    {
        string file = Path.Combine(root, TradesName);
        if (!File.Exists(file)) return pack;

        byte[] bytes = File.ReadAllBytes(file);
        Feed(hasher, bytes);
        try
        {
            return pack with
            {
                Trades = JsonSerializer.Deserialize<AuthoredTrades>(WithoutMark(bytes), Options)
                    ?? throw new PeoplePackException($"{TradesName} is empty"),
            };
        }
        catch (JsonException ex)
        {
            throw new PeoplePackException($"{TradesName}, {ex.Path ?? "$"}: {ex.Message}", ex);
        }
    }

    private static AuthoredInstruction[] ReadSchedule(string file, string name, IncrementalHash hasher)
    {
        byte[] bytes = File.ReadAllBytes(file);
        Feed(hasher, bytes);
        try
        {
            return JsonSerializer.Deserialize<AuthoredInstruction[]>(WithoutMark(bytes), Options)
                ?? Array.Empty<AuthoredInstruction>();
        }
        catch (JsonException ex)
        {
            throw new PeoplePackException($"{name}, {ex.Path ?? "$"}: {ex.Message}", ex);
        }
    }

    /// <summary>
    /// Adds what the author took over from earlier worlds: every file of <c>adopted/</c>, in order of name.
    /// </summary>
    /// <remarks>
    /// Kept apart from the histories so that no tool ever writes in the author's own pages, and one file
    /// for each time so that taking an adoption back is deleting it.
    /// </remarks>
    private static PeoplePack WithAdopted(
        PeoplePack pack, List<AuthoredPeople> peoples, string root, IncrementalHash hasher)
    {
        string folder = Path.Combine(root, AdoptedPieces.FolderName);
        if (!Directory.Exists(folder)) return pack;

        string[] files = Directory.GetFiles(folder, "*.json");
        Array.Sort(files, StringComparer.Ordinal);
        var schedule = new List<AuthoredInstruction>(pack.Schedule);
        foreach (string file in files)
        {
            byte[] bytes = File.ReadAllBytes(file);
            Feed(hasher, bytes);

            string name = $"{AdoptedPieces.FolderName}/{Path.GetFileName(file)}";
            AdoptedPieces adopted;
            try
            {
                adopted = JsonSerializer.Deserialize<AdoptedPieces>(WithoutMark(bytes), Options)
                    ?? throw new PeoplePackException($"{name} is empty");
            }
            catch (JsonException ex)
            {
                throw new PeoplePackException($"{name}, {ex.Path ?? "$"}: {ex.Message}", ex);
            }

            Known(adopted.Unknown, name);
            foreach (AuthoredInstruction one in adopted.Schedule) schedule.Add(one with { Adopted = name });
            foreach (string id in adopted.Facts.Keys)
            {
                if (!peoples.Exists(people => people.Id == id))
                {
                    throw new PeoplePackException($"{name}: no people '{id}' in the pack");
                }
            }

            for (int i = 0; i < peoples.Count; i++)
            {
                if (!adopted.Facts.TryGetValue(peoples[i].Id, out IReadOnlyList<AuthoredFact>? taken)) continue;

                AuthoredHistory history = peoples[i].History ?? new AuthoredHistory { People = peoples[i].Id };
                var facts = new List<AuthoredFact>(history.Facts);
                foreach (AuthoredFact fact in taken) facts.Add(fact with { Adopted = name });
                peoples[i] = peoples[i] with { History = history with { Facts = facts } };
            }
        }

        return pack with { Schedule = schedule };
    }

    private static PeoplePack WithBranch(PeoplePack pack, string file, IncrementalHash hasher)
    {
        string name = Path.GetFileName(file);
        if (!File.Exists(file)) throw new PeoplePackException($"no branch file '{file}'");

        AuthoredInstruction[] added = ReadSchedule(file, name, hasher);
        if (added.Length == 0) throw new PeoplePackException($"{name}: needs at least one instruction");

        var schedule = new List<AuthoredInstruction>(pack.Schedule);
        int first = 0;
        foreach (AuthoredInstruction one in added)
        {
            first = Math.Min(first, one.First);
            int replaced = schedule.FindIndex(0, pack.Schedule.Count, old => old.Id == one.Id);
            if (replaced < 0)
            {
                schedule.Add(one);
                continue;
            }

            // What it takes the place of no longer happens either, and may have been earlier.
            first = Math.Min(first, schedule[replaced].First);
            schedule[replaced] = one;
        }

        return pack with { Schedule = schedule, BranchesAt = first };
    }

    /// <summary>
    /// Bytes as the author's editor left them, without the mark some editors put first and with
    /// line endings evened out, so a pack copied between machines stays the same pack.
    /// </summary>
    private static void Feed(IncrementalHash hasher, byte[] bytes)
    {
        string text = Encoding.UTF8.GetString(WithoutMark(bytes)).Replace("\r\n", "\n");
        byte[] even = Encoding.UTF8.GetBytes(text);

        // The length first, so two files cannot trade a line between them unnoticed.
        hasher.AppendData(BitConverter.GetBytes((long)even.Length));
        hasher.AppendData(even);
    }

    private static ReadOnlySpan<byte> WithoutMark(byte[] bytes) =>
        bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF
            ? bytes.AsSpan(3)
            : bytes;

    /// <summary>Reads <c>history/&lt;people id&gt;.json</c> for every people that has one.</summary>
    private static void ReadHistories(List<AuthoredPeople> peoples, string root, IncrementalHash hasher)
    {
        string folder = Path.Combine(root, AuthoredHistory.FolderName);
        if (!Directory.Exists(folder)) return;

        // Matched against what is there rather than built from an id, so a file that belongs to
        // nobody is said, and an id can never name a file outside the folder.
        string[] files = Directory.GetFiles(folder, "*.json");
        Array.Sort(files, StringComparer.Ordinal);
        var left = new List<string>(files);

        for (int i = 0; i < peoples.Count; i++)
        {
            string? path = left.Find(file => Path.GetFileNameWithoutExtension(file) == peoples[i].Id);
            if (path is null) continue;

            left.Remove(path);
            byte[] bytes = File.ReadAllBytes(path);
            Feed(hasher, bytes);

            string name = $"{AuthoredHistory.FolderName}/{Path.GetFileName(path)}";
            try
            {
                AuthoredHistory history = JsonSerializer.Deserialize<AuthoredHistory>(WithoutMark(bytes), Options)
                    ?? throw new PeoplePackException($"{name} is empty");
                peoples[i] = peoples[i] with { History = history };
            }
            catch (JsonException ex)
            {
                throw new PeoplePackException($"{name}, {ex.Path ?? "$"}: {ex.Message}", ex);
            }
        }

        if (left.Count > 0)
        {
            string name = Path.GetFileName(left[0]);
            throw new PeoplePackException(
                $"{AuthoredHistory.FolderName}/{name}: no people '{Path.GetFileNameWithoutExtension(name)}' in the pack");
        }
    }

    private static PeoplePack WithOrigins(PeoplePack pack, string root, IncrementalHash hasher)
    {
        if (pack.Origins is not { } origins) return pack;

        Known(origins.Unknown, "origins");
        if (origins.Realms < 0) throw new PeoplePackException("origins.realms: cannot be negative");
        if (origins.File is not { } file) throw new PeoplePackException("origins: needs a 'file'");

        byte[] bytes = File.ReadAllBytes(Inside(root, file, problem => new PeoplePackException($"origins.file: {problem}")));
        Feed(hasher, bytes);
        try
        {
            Prehistory before = JsonSerializer.Deserialize<Prehistory>(WithoutMark(bytes), OriginsOptions)
                ?? throw new PeoplePackException($"{file} is empty");
            before.Validate(file);
            return pack with { Before = before };
        }
        catch (JsonException ex)
        {
            throw new PeoplePackException($"{file}, {ex.Path ?? "$"}: {ex.Message}", ex);
        }
    }

    /// <summary>The full path of a file named by the pack, which must exist and lie within it.</summary>
    private static string Inside(string root, string relative, Func<string, PeoplePackException> fault)
    {
        string path = Path.GetFullPath(Path.Combine(root, relative));
        string within = root.EndsWith(Path.DirectorySeparatorChar) ? root : root + Path.DirectorySeparatorChar;
        if (!path.StartsWith(within, StringComparison.Ordinal)) throw fault($"'{relative}' is outside the pack");
        if (!File.Exists(path)) throw fault($"no file '{relative}'");
        return path;
    }

    private static AuthoredPeople WithCorpus(AuthoredPeople people, string root, IncrementalHash hasher)
    {
        if (people.Language?.Names is not { } relative) return people;

        byte[] bytes = File.ReadAllBytes(Inside(root, relative, problem => Fault(people, "language.names", problem)));
        Feed(hasher, bytes);

        try
        {
            return people with
            {
                Corpus = NameCorpus.Parse(people.Id, Encoding.UTF8.GetString(WithoutMark(bytes))),
            };
        }
        catch (InvalidOperationException ex)
        {
            throw new PeoplePackException($"people '{people.Id}', language.names: {ex.Message}", ex);
        }
    }

    /// <summary>Checks everything that can be known without a world.</summary>
    public void Validate()
    {
        if (Format != CurrentFormat)
        {
            throw new PeoplePackException($"format: expected {CurrentFormat}, found {Format}");
        }

        Known(Unknown, "the pack");
        if (Others < 0) throw new PeoplePackException("others: cannot be negative");
        if (Peoples.Count == 0) throw new PeoplePackException("peoples: at least one is needed");

        if (Ending is { } ending)
        {
            Known(ending.Unknown, "ending");
            if (string.IsNullOrWhiteSpace(ending.Name) || string.IsNullOrWhiteSpace(ending.Text))
            {
                throw new PeoplePackException("ending: needs a 'name' and a 'text'");
            }

            if (!(ending.AtSea is >= 0.0 and <= 1.0) || !(ending.AtSeaFromCoast is >= 0.0 and <= 1.0))
            {
                throw new PeoplePackException("ending: 'atSea' and 'atSeaFromCoast' must be from 0 to 1");
            }
        }

        Trades?.Validate();

        for (int i = 0; i < Peoples.Count; i++)
        {
            AuthoredPeople people = Peoples[i];
            if (string.IsNullOrWhiteSpace(people.Id))
            {
                throw new PeoplePackException($"peoples[{i}]: needs an 'id'");
            }

            for (int j = 0; j < i; j++)
            {
                if (Peoples[j].Id == people.Id) throw Fault(people, "id", "used twice");
            }

            Check(people);
        }

        foreach (AuthoredPeople people in Peoples) people.History?.Validate(people, this);

        foreach (AuthoredRelation relation in Relations)
        {
            Known(relation.Unknown, "relations");
            if (Find(relation.From) is null || Find(relation.To) is null || relation.From == relation.To)
            {
                throw new PeoplePackException(
                    $"relations: '{relation.From}' to '{relation.To}' must join two different peoples of the pack");
            }

            if (!(relation.Opinion >= -1.0 && relation.Opinion <= 1.0))
            {
                throw new PeoplePackException(
                    $"relations: opinion of '{relation.From}' about '{relation.To}' must be from -1 to 1");
            }
        }

        AuthoredInstruction.Validate(this);
    }

    public AuthoredPeople? Find(string id)
    {
        foreach (AuthoredPeople people in Peoples)
        {
            if (people.Id == id) return people;
        }

        return null;
    }

    private static void Check(AuthoredPeople people)
    {
        string who = $"people '{people.Id}'";
        Known(people.Unknown, who);
        Known(people.Language?.Unknown, who + ", language");
        Known(people.Titles?.Unknown, who + ", titles");
        Known(people.Values?.Unknown, who + ", values");
        Known(people.Homeland?.Unknown, who + ", homeland");
        Known(people.Faith?.Unknown, who + ", faith");

        if (string.IsNullOrWhiteSpace(people.Name)) throw Fault(people, "name", "is needed");
        if (people.Appears is < 1) throw Fault(people, "appears", "counts years before the end, from 1");

        if (people.TermYears is < 0) throw Fault(people, "termYears", "cannot be negative; 0 is for life");

        if (people.Language is { } language)
        {
            if (language.Names is not null && language.Blend.Count > 0)
            {
                throw Fault(people, "language", "takes 'names' or 'blend', not both");
            }

            if (language.Names is null && language.Blend.Count == 0)
            {
                throw Fault(people, "language", "needs 'names' or 'blend'");
            }

            foreach (string family in language.Blend)
            {
                if (Array.IndexOf(NameCorpus.FamilyNames, family) < 0)
                {
                    throw Fault(people, "language.blend",
                        $"no family '{family}'; known: {string.Join(", ", NameCorpus.FamilyNames)}");
                }
            }
        }

        if (people.Values is { } v)
        {
            Unit(people, "values.aggression", v.Aggression);
            Unit(people, "values.expansionism", v.Expansionism);
            Unit(people, "values.piety", v.Piety);
            Unit(people, "values.tradition", v.Tradition);
            Unit(people, "values.mercantile", v.Mercantile);
            Unit(people, "values.learning", v.Learning);
        }

        if (people.Faith is { } f)
        {
            Unit(people, "faith.fervour", f.Fervour);
            Unit(people, "faith.zealotry", f.Zealotry);
            Unit(people, "faith.tolerance", f.Tolerance);
            foreach (CanonGod god in f.Gods)
            {
                if (string.IsNullOrWhiteSpace(god.Name)) throw Fault(people, "faith.gods", "each needs a 'name'");
            }

            foreach (CanonBelief belief in f.Beliefs)
            {
                if (string.IsNullOrWhiteSpace(belief.Title) || string.IsNullOrWhiteSpace(belief.Text))
                {
                    throw Fault(people, "faith.beliefs", "each needs a 'title' and a 'text'");
                }
            }

            foreach (CanonPlace place in f.Places ?? Array.Empty<CanonPlace>())
            {
                if (string.IsNullOrWhiteSpace(place.Name)) throw Fault(people, "faith.places", "each needs a 'name'");
                if (place.Since is > 0) throw Fault(people, "faith.places", "'since' counts back from the end, so 0 or less");
                if (place.At is null && !place.Name.Contains("{town}", StringComparison.Ordinal))
                {
                    throw Fault(people, "faith.places", $"'{place.Name}' needs 'at', or {{town}} in its name");
                }
            }
        }

        if (people.Homeland is not { } home) return;

        if (home.X.HasValue != home.Z.HasValue) throw Fault(people, "homeland", "needs both 'x' and 'z'");
        if (home.Latitude is { } band
            && !(band.Count == 2 && band[0] >= 0.0 && band[1] <= 1.0 && band[0] < band[1]))
        {
            throw Fault(people, "homeland.latitude", "is [from, to], from 0 at the north edge to 1 at the south");
        }

        foreach (Biome biome in home.Biomes)
        {
            if (!BiomeClassifier.IsHabitable(biome))
            {
                throw Fault(people, "homeland.biomes", $"nobody can live in {biome}");
            }
        }
    }

    private static void Unit(AuthoredPeople people, string field, double? value)
    {
        if (value is { } v && !(v >= 0.0 && v <= 1.0)) throw Fault(people, field, "must be from 0 to 1");
    }

    internal static void Known(Dictionary<string, JsonElement>? unknown, string where)
    {
        if (unknown is null || unknown.Count == 0) return;

        var keys = new List<string>(unknown.Keys);
        keys.Sort(StringComparer.Ordinal);
        throw new PeoplePackException($"{where}: unknown key '{string.Join("', '", keys)}'");
    }

    private static PeoplePackException Fault(AuthoredPeople people, string field, string problem) =>
        new($"people '{people.Id}', {field}: {problem}");
}
