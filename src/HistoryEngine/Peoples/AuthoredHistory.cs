using System.Text.Json;
using System.Text.Json.Serialization;
using HistoryEngine.Entities;

namespace HistoryEngine.Peoples;

/// <summary>What a written fact is, and so what the engine owes it.</summary>
public enum FactKind
{
    // ---- Told: the author's words in the chronicle, with no effect. ----
    Text = 0,
    Faith = 1,
    Law = 2,
    Custom = 3,

    // ---- People the author named, each matched to somebody of the simulation. ----
    Ruler = 10,
    Figure = 11,

    // ---- Done to the world at their date. ----
    TownFounded = 20,
    TownLost = 21,
    Famine = 22,
    Plague = 23,
    Exodus = 24,
    War = 25,
    Peace = 26,
    Prosperity = 27,

    /// <summary>The ruler names an heir, under <see cref="SuccessionLaw.Adoptive"/>.</summary>
    Adoption = 28,

    // ---- Kept from happening. ----
    Never = 40,
}

/// <summary>Something a people is never to do, or never to have done to it.</summary>
public enum Prohibition
{
    /// <summary>No war at all, whoever starts it.</summary>
    War = 0,

    /// <summary>It starts no war. Others may still attack it.</summary>
    DeclareWar = 1,

    Revolt = 2,

    /// <summary>No part of the realm breaks away or passes to a neighbour by revolt.</summary>
    Secession = 3,

    Adoption = 4,

    /// <summary>It takes no land on the sea.</summary>
    Coast = 5,

    /// <summary>It founds no mine, and none of its towns becomes known for one.</summary>
    Mine = 6,

    /// <summary>No ruler is close kin of one who reigned before.</summary>
    Inheritance = 7,

    /// <summary>No ruler is of another house than the first.</summary>
    OtherHouse = 8,

    /// <summary>Nobody is married while they reign.</summary>
    MarriedRuler = 9,

    /// <summary>No dealings with one other people, or with any: no war, alliance, trade or visit.</summary>
    Contact = 10,

    /// <summary>What it once held and lost stays lost: nobody finds it, whoever goes looking.</summary>
    Recovery = 11,
}

/// <summary>How much the engine may add of its own during an era.</summary>
public enum Invention
{
    /// <summary>Anything that contradicts no fact.</summary>
    Free = 0,

    /// <summary>Small things only: no war that is not written.</summary>
    Minor = 1,
}

/// <summary>A named stretch of a people's history.</summary>
public sealed record AuthoredEra
{
    public string Id { get; init; } = string.Empty;

    public string Title { get; init; } = string.Empty;

    public int? From { get; init; }

    public int? To { get; init; }

    public Invention Invent { get; init; }

    /// <summary>For the author. Never read by the simulation.</summary>
    public string? Note { get; init; }

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }
}

/// <summary>
/// One thing the author states as true.
/// </summary>
/// <remarks>
/// Dates count from the end of the run: -230 is 230 years before it, 0 is the last year. An author
/// knows how long ago a thing was, and that stays true however long the run is.
/// </remarks>
public sealed record AuthoredFact
{
    public string Id { get; init; } = string.Empty;

    public FactKind? Kind { get; init; }

    public int? At { get; init; }

    public int? From { get; init; }

    public int? To { get; init; }

    /// <summary>The town, person or sickness the fact names.</summary>
    public string? Name { get; init; }

    /// <summary>The author's words, printed in the chronicle as they are.</summary>
    public string? Text { get; init; }

    /// <summary>The other people of a war, a peace or a lack of contact, by its id in the pack.</summary>
    public string? With { get; init; }

    /// <summary>What a <see cref="FactKind.Never"/> keeps from happening.</summary>
    public IReadOnlyList<Prohibition> What { get; init; } = Array.Empty<Prohibition>();

    /// <summary>Share of the people a famine or an exodus costs over its whole length.</summary>
    public double? Loss { get; init; }

    /// <summary>What prosperity does to the number of people a place can feed: 1 changes nothing.</summary>
    public double? Factor { get; init; }

    /// <summary>What a war is over.</summary>
    public CasusBelli? Over { get; init; }

    /// <summary>Where a town goes, in world units.</summary>
    public int? X { get; init; }

    public int? Z { get; init; }

    /// <summary>Which ruler of the people this is, the first being 1.</summary>
    public int? Rank { get; init; }

    public Sex? Sex { get; init; }

    /// <summary>Age in the fact's first year.</summary>
    public int? Age { get; init; }

    /// <summary>When they die, as a date like any other.</summary>
    public int? Dies { get; init; }

    /// <summary>How they come out of the day the world ends, when the pack has one.</summary>
    public FigureFate? Fate { get; init; }

    /// <summary>What a person who does not reign holds. Only a governorship can be given.</summary>
    public OfficeKind? Office { get; init; }

    /// <summary>For the author. Never read by the simulation.</summary>
    public string? Source { get; init; }

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }

    /// <summary>The file it was adopted from, or null when it stands in the people's own history.</summary>
    [JsonIgnore]
    public string? Adopted { get; init; }

    [JsonIgnore]
    public int? First => At ?? From;

    [JsonIgnore]
    public int? Last => At ?? To;

    /// <summary>Whether the fact changes the simulation, rather than being told in it.</summary>
    [JsonIgnore]
    public bool Acts => Kind is >= FactKind.TownFounded and <= FactKind.Adoption;
}

/// <summary>A people's history as its author wrote it: <c>history/&lt;people id&gt;.json</c>.</summary>
public sealed record AuthoredHistory
{
    public const string FolderName = "history";

    /// <summary>The people it belongs to. Must match the file's name.</summary>
    public string People { get; init; } = string.Empty;

    /// <summary>Whether a ruler whose written reign is over steps down, rather than dying of it.</summary>
    public bool Renounce { get; init; }

    public IReadOnlyList<AuthoredEra> Eras { get; init; } = Array.Empty<AuthoredEra>();

    public IReadOnlyList<AuthoredFact> Facts { get; init; } = Array.Empty<AuthoredFact>();

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }

    /// <summary>Checks everything that can be known without a world.</summary>
    internal void Validate(AuthoredPeople people, PeoplePack pack)
    {
        string file = $"{FolderName}/{people.Id}.json";
        if (People != people.Id) throw new PeoplePackException($"{file}: 'people' must be '{people.Id}'");
        PeoplePack.Known(Unknown, file);

        for (int i = 0; i < Eras.Count; i++)
        {
            AuthoredEra era = Eras[i];
            string where = $"{file}, era '{era.Id}'";
            if (string.IsNullOrWhiteSpace(era.Id)) throw new PeoplePackException($"{file}, eras[{i}]: needs an 'id'");
            PeoplePack.Known(era.Unknown, where);
            if (string.IsNullOrWhiteSpace(era.Title)) throw new PeoplePackException($"{where}: needs a 'title'");
            if (era.From is not { } from || era.To is not { } to || from >= to || to > 0)
            {
                throw new PeoplePackException(
                    $"{where}: needs 'from' before 'to', counted back from the end (-300 to -200)");
            }

            for (int j = 0; j < i; j++)
            {
                if (Eras[j].Id == era.Id) throw new PeoplePackException($"{where}: id used twice");
                if (from < Eras[j].To && Eras[j].From < to)
                {
                    throw new PeoplePackException($"{where}: overlaps era '{Eras[j].Id}'");
                }
            }
        }

        for (int i = 0; i < Facts.Count; i++)
        {
            AuthoredFact fact = Facts[i];
            if (string.IsNullOrWhiteSpace(fact.Id))
            {
                throw new PeoplePackException($"{fact.Adopted ?? file}, facts[{i}]: needs an 'id'");
            }

            for (int j = 0; j < i; j++)
            {
                if (Facts[j].Id == fact.Id) throw Fault(file, fact, "id used twice");
            }

            Check(file, people, pack, fact);
        }

        CheckReigns(file);
    }

    private void Check(string file, AuthoredPeople people, PeoplePack pack, AuthoredFact fact)
    {
        PeoplePack.Known(fact.Unknown, $"{fact.Adopted ?? file}, fact '{fact.Id}'");
        if (fact.Kind is not { } kind) throw Fault(file, fact, "needs a 'kind'");

        CheckDates(file, people, fact, kind);

        bool named = !string.IsNullOrWhiteSpace(fact.Name);
        if (kind is FactKind.TownFounded or FactKind.TownLost && !named)
        {
            throw Fault(file, fact, "needs the 'name' of the town");
        }

        if (kind <= FactKind.Figure && string.IsNullOrWhiteSpace(fact.Text))
        {
            throw Fault(file, fact, "needs a 'text'");
        }

        // A field the kind does not read would be an intention silently dropped.
        Only(file, fact, "what", fact.What.Count > 0, kind == FactKind.Never);
        Only(file, fact, "loss", fact.Loss.HasValue, kind is FactKind.Famine or FactKind.Exodus);
        Only(file, fact, "factor", fact.Factor.HasValue, kind == FactKind.Prosperity);
        bool person = kind is FactKind.Ruler or FactKind.Figure;
        Only(file, fact, "rank", fact.Rank.HasValue, kind == FactKind.Ruler);
        Only(file, fact, "sex", fact.Sex.HasValue, person);
        Only(file, fact, "age", fact.Age.HasValue, person);
        Only(file, fact, "dies", fact.Dies.HasValue, person);
        Only(file, fact, "fate", fact.Fate.HasValue, person);
        if (fact.Fate is { } fate)
        {
            if (pack.Ending is null) throw Fault(file, fact, "'fate' needs a pack with an 'ending'");
            if (fact.Dies.HasValue && fate != FigureFate.Died) throw Fault(file, fact, "takes 'dies' or 'fate', not both");
        }

        Only(file, fact, "office", fact.Office.HasValue, kind == FactKind.Figure);
        if (person) CheckPerson(file, fact);
        if (kind == FactKind.Adoption && people.Succession != SuccessionLaw.Adoptive)
        {
            throw Fault(file, fact, "needs a people whose 'succession' is Adoptive");
        }

        Only(file, fact, "with", fact.With is not null, kind is FactKind.War or FactKind.Peace or FactKind.Never);
        Only(file, fact, "over", fact.Over.HasValue, kind == FactKind.War);
        Only(file, fact, "x", fact.X.HasValue || fact.Z.HasValue, kind == FactKind.TownFounded);
        if (fact.X.HasValue != fact.Z.HasValue) throw Fault(file, fact, "needs both 'x' and 'z'");

        if (kind == FactKind.Never && fact.What.Count == 0)
        {
            throw Fault(file, fact, $"needs 'what': {string.Join(", ", Enum.GetNames<Prohibition>())}");
        }

        if (kind == FactKind.Never && fact.With is { } stranger)
        {
            if (fact.What.Count != 1 || fact.What[0] != Prohibition.Contact)
            {
                throw Fault(file, fact, "takes 'with' only when 'what' is Contact alone");
            }

            if (stranger == people.Id || pack.Find(stranger) is null)
            {
                throw Fault(file, fact, "needs 'with' to be another people of the pack");
            }
        }

        if (fact.Loss is { } loss && !(loss > 0.0 && loss <= 0.9))
        {
            throw Fault(file, fact, "'loss' must be above 0 and at most 0.9");
        }

        if (kind == FactKind.Prosperity && !(fact.Factor is { } factor && factor >= 0.25 && factor <= 4.0))
        {
            throw Fault(file, fact, "needs a 'factor' from 0.25 to 4");
        }

        if (named && kind is FactKind.TownLost or FactKind.Famine or FactKind.Plague or FactKind.Exodus
                or FactKind.Prosperity)
        {
            CheckTown(file, people, fact, kind);
        }

        if (kind is FactKind.War or FactKind.Peace) CheckForeign(file, people, pack, fact, kind);
    }

    private static void CheckPerson(string file, AuthoredFact fact)
    {
        if (fact.Rank is < 1) throw Fault(file, fact, "'rank' counts from 1");
        if (fact.Age is < 16 or > 95) throw Fault(file, fact, "'age' must be from 16 to 95");
        if (fact.Dies is { } dies && (dies < fact.Last || dies > 0))
        {
            throw Fault(file, fact, "'dies' must not come before the fact, nor after 0");
        }

        if (fact.Office is { } office && office != OfficeKind.Governor)
        {
            throw Fault(file, fact, "'office' can only be Governor");
        }

        if (string.IsNullOrWhiteSpace(fact.Name) && fact.Kind == FactKind.Figure
            && (fact.Sex.HasValue || fact.Age.HasValue || fact.Dies.HasValue || fact.Office.HasValue))
        {
            throw Fault(file, fact, "needs a 'name' before anything else can be said of them");
        }
    }

    /// <summary>Two reigns at once, or a rank that runs backwards, is a slip only its author can mend.</summary>
    private void CheckReigns(string file)
    {
        for (int i = 0; i < Facts.Count; i++)
        {
            AuthoredFact one = Facts[i];
            if (one.Kind != FactKind.Ruler) continue;

            for (int j = 0; j < Facts.Count; j++)
            {
                AuthoredFact two = Facts[j];
                if (j == i || two.Kind != FactKind.Ruler) continue;

                bool meet = one.First <= two.Last && two.First <= one.Last;
                if (j < i && meet && one.From.HasValue && two.From.HasValue)
                {
                    throw Fault(file, one, $"overlaps the reign of fact '{two.Id}'");
                }

                if (meet && one.Name is not null && two.Name is not null && one.Name != two.Name)
                {
                    throw Fault(file, one, $"overlaps the reign of fact '{two.Id}', under another name");
                }

                if (one.Rank is { } rank && two.Rank is { } other
                    && ((one.First < two.First && rank > other) || (one.First == two.First && rank != other)))
                {
                    throw Fault(file, two, $"its 'rank' does not follow the one of fact '{one.Id}'");
                }
            }
        }
    }

    private static void CheckDates(string file, AuthoredPeople people, AuthoredFact fact, FactKind kind)
    {
        bool range = fact.From.HasValue || fact.To.HasValue;
        if (fact.At.HasValue && range) throw Fault(file, fact, "takes 'at' or 'from' and 'to', not both");
        if (fact.From.HasValue != fact.To.HasValue) throw Fault(file, fact, "needs both 'from' and 'to'");
        if (range && fact.From > fact.To) throw Fault(file, fact, "'from' must come before 'to'");

        // A prohibition without dates holds for the whole run.
        if (!fact.At.HasValue && !range && kind != FactKind.Never)
        {
            throw Fault(file, fact, "needs a date: 'at', or 'from' and 'to'");
        }

        if (fact.Last is > 0) throw Fault(file, fact, "dates count back from the end: -230, or 0 for the last year");

        if (range && kind is FactKind.TownFounded or FactKind.TownLost or FactKind.Plague or FactKind.War
                or FactKind.Peace or FactKind.Adoption && !fact.At.HasValue)
        {
            throw Fault(file, fact, "happens in one year: use 'at'");
        }

        if (kind == FactKind.Prosperity && !range) throw Fault(file, fact, "lasts: use 'from' and 'to'");

        // Before its first realm a people has no towns to starve and no army to send.
        if ((fact.Acts || kind == FactKind.Ruler) && people.Appears is { } appears && fact.First < -appears)
        {
            throw Fault(file, fact,
                $"is dated before the people appears ({-appears}); only what is told can be that old");
        }
    }

    /// <summary>A town must be one the history itself puts on the map, and still there.</summary>
    private void CheckTown(string file, AuthoredPeople people, AuthoredFact fact, FactKind kind)
    {
        // A sickness has a name of its own; it is not a town's.
        if (kind == FactKind.Plague) return;

        bool known = fact.Name == people.Capital;
        foreach (AuthoredFact other in Facts)
        {
            if (other.Name != fact.Name) continue;
            if (other.Kind == FactKind.TownFounded && other.At <= fact.First) known = true;
            if (other.Kind == FactKind.TownLost && other.Id != fact.Id && other.At <= fact.Last)
            {
                throw Fault(file, fact, $"'{fact.Name}' is lost by then (fact '{other.Id}')");
            }
        }

        if (!known)
        {
            throw Fault(file, fact, $"'{fact.Name}' is neither the capital nor a town founded by then");
        }
    }

    private static void CheckForeign(
        string file, AuthoredPeople people, PeoplePack pack, AuthoredFact fact, FactKind kind)
    {
        AuthoredPeople? other = fact.With is null ? null : pack.Find(fact.With);
        if (other is null || other.Id == people.Id)
        {
            throw Fault(file, fact, "needs 'with', another people of the pack");
        }

        if (other.Appears is { } appears && fact.At < -appears)
        {
            throw Fault(file, fact, $"'{other.Id}' has not appeared yet ({-appears})");
        }

        if (kind == FactKind.Peace)
        {
            if (!PeaceEndsAWar(people, other, fact.At!.Value))
            {
                throw Fault(file, fact, $"ends no written war between '{people.Id}' and '{other.Id}'");
            }

            return;
        }

        if (fact.Over is CasusBelli.Unknown or CasusBelli.RelicClaim or CasusBelli.Homage)
        {
            throw Fault(file, fact, $"'over' cannot be {fact.Over}: nothing written says which relic, or why");
        }

        // Two of the author's own facts against each other: said now, not after a long run.
        int at = fact.At!.Value;
        Refuse(people, BarsWar(people, attacks: true, at) ?? Apart(people, other, at));
        Refuse(other, BarsWar(other, attacks: false, at) ?? Apart(other, people, at));

        void Refuse(AuthoredPeople side, string? rule)
        {
            if (rule is not null) throw Fault(file, fact, $"contradicts fact '{rule}' of '{side.Id}'");
        }
    }

    /// <summary>The fact of a people that rules out its being at war at this date, if there is one.</summary>
    internal static string? BarsWar(AuthoredPeople side, bool attacks, int date) =>
        Rule(side, date, (_, what) => what == Prohibition.War || (attacks && what == Prohibition.DeclareWar));

    /// <summary>The fact of a people that keeps it from all dealings with another, if there is one.</summary>
    internal static string? Apart(AuthoredPeople people, AuthoredPeople other, int date) =>
        Rule(people, date, (rule, what) =>
            what == Prohibition.Contact && (rule.With is null || rule.With == other.Id));

    private static string? Rule(AuthoredPeople side, int date, Func<AuthoredFact, Prohibition, bool> rulesOut)
    {
        foreach (AuthoredFact rule in side.History?.Facts ?? Array.Empty<AuthoredFact>())
        {
            if (rule.Kind != FactKind.Never || !Covers(rule, date)) continue;

            foreach (Prohibition what in rule.What)
            {
                if (rulesOut(rule, what)) return rule.Id;
            }
        }

        return null;
    }

    /// <summary>Either side may have written the war down.</summary>
    private static bool PeaceEndsAWar(AuthoredPeople one, AuthoredPeople two, int at)
    {
        return Wrote(one, two) || Wrote(two, one);

        bool Wrote(AuthoredPeople writer, AuthoredPeople other)
        {
            foreach (AuthoredFact fact in writer.History?.Facts ?? Array.Empty<AuthoredFact>())
            {
                if (fact.Kind == FactKind.War && fact.With == other.Id && fact.At < at) return true;
            }

            return false;
        }
    }

    internal static bool Covers(AuthoredFact fact, int date) =>
        (fact.First is not { } first || first <= date) && (fact.Last is not { } last || date <= last);

    private static void Only(string file, AuthoredFact fact, string field, bool given, bool allowed)
    {
        if (given && !allowed) throw Fault(file, fact, $"'{field}' means nothing for {fact.Kind}");
    }

    private static PeoplePackException Fault(string file, AuthoredFact fact, string problem) =>
        new($"{fact.Adopted ?? file}, fact '{fact.Id}': {problem}");
}
