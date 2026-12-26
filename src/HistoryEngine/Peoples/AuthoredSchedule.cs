using System.Text.Json;
using System.Text.Json.Serialization;
using HistoryEngine.Entities;

namespace HistoryEngine.Peoples;

/// <summary>What an author asks the engine to bring about.</summary>
public enum InstructionKind
{
    /// <summary>The two know of each other from this year on, however far apart they live.</summary>
    Contact = 0,

    /// <summary>They think ill of each other for a time. War is likely, not certain.</summary>
    Tension = 1,

    /// <summary>One attacks the other, in this year or at the best moment of a window.</summary>
    War = 2,

    /// <summary>Any war between them ends, and none begins until the last year.</summary>
    Truce = 3,

    /// <summary>They are allies from one year to another.</summary>
    Alliance = 4,

    /// <summary>What one thinks of the other becomes this, and is then free to change.</summary>
    Opinion = 5,

    /// <summary>A people's temper changes.</summary>
    Values = 6,

    /// <summary>Whoever reigns dies.</summary>
    RulerDies = 7,
}

/// <summary>
/// One entry of a pack's schedule.
/// </summary>
/// <remarks>
/// <b>Asked for, not known.</b> A fact is true, and a world that contradicts one is refused. An
/// instruction is a wish about what the texts leave open: it gives way to facts, and one that could
/// not be carried out is reported.
/// </remarks>
public sealed record AuthoredInstruction
{
    public string Id { get; init; } = string.Empty;

    public InstructionKind? Do { get; init; }

    /// <summary>The people it is about. In a war, the one that attacks.</summary>
    public string People { get; init; } = string.Empty;

    /// <summary>The other people.</summary>
    public string? With { get; init; }

    public int? At { get; init; }

    public int? From { get; init; }

    public int? To { get; init; }

    /// <summary>How bad a tension is, from 0 to 1, or an opinion, from -1 to 1.</summary>
    public double? Level { get; init; }

    /// <summary>What a war, or a war that comes of a tension, is over.</summary>
    public CasusBelli? Over { get; init; }

    public AuthoredValues? Values { get; init; }

    /// <summary>The author's words, printed in the chronicle when it begins.</summary>
    public string? Text { get; init; }

    /// <summary>For the author. Never read by the simulation.</summary>
    public string? Note { get; init; }

    /// <summary>The file of <c>adopted/</c> it came from.</summary>
    [JsonIgnore]
    public string? Adopted { get; init; }

    [JsonExtensionData]
    public Dictionary<string, JsonElement>? Unknown { get; init; }

    [JsonIgnore]
    public int First => At ?? From ?? 0;

    [JsonIgnore]
    public int Last => At ?? To ?? 0;

    internal bool Joins(string one, string two) =>
        (People == one && With == two) || (People == two && With == one);

    /// <summary>Checks everything that can be known without a world.</summary>
    internal static void Validate(PeoplePack pack)
    {
        for (int i = 0; i < pack.Schedule.Count; i++)
        {
            AuthoredInstruction one = pack.Schedule[i];
            if (string.IsNullOrWhiteSpace(one.Id)) throw new PeoplePackException($"schedule[{i}]: needs an 'id'");
            PeoplePack.Known(one.Unknown, $"schedule '{one.Id}'");
            PeoplePack.Known(one.Values?.Unknown, $"schedule '{one.Id}', values");
            for (int j = 0; j < i; j++)
            {
                if (pack.Schedule[j].Id == one.Id) throw one.Fault("id used twice");
            }

            one.Check(pack);
        }

        for (int i = 0; i < pack.Schedule.Count; i++)
        {
            for (int j = 0; j < i; j++) pack.Schedule[i].Against(pack.Schedule[j]);
        }
    }

    private void Check(PeoplePack pack)
    {
        if (Do is not { } kind) throw Fault($"needs 'do': {string.Join(", ", Enum.GetNames<InstructionKind>())}");

        AuthoredPeople people = pack.Find(People) ?? throw Fault("needs 'people', the id of a people of the pack");
        bool alone = kind is InstructionKind.Values or InstructionKind.RulerDies;
        AuthoredPeople? other = With is null ? null : pack.Find(With);
        if (!alone && (other is null || other.Id == people.Id)) throw Fault("needs 'with', another people of the pack");

        // A field the kind does not read would be an intention silently dropped.
        Only("with", With is not null, !alone);
        Only("level", Level.HasValue, kind is InstructionKind.Tension or InstructionKind.Opinion);
        Only("over", Over.HasValue, kind is InstructionKind.Tension or InstructionKind.War);
        Only("values", Values is not null, kind == InstructionKind.Values);

        CheckDates(kind);
        foreach (AuthoredPeople? side in new[] { people, other })
        {
            if (side?.Appears is { } appears && First < -appears)
            {
                throw Fault($"is dated before '{side.Id}' appears ({-appears})");
            }
        }

        if (kind == InstructionKind.Tension && !(Level is > 0.0 and <= 1.0))
        {
            throw Fault("needs a 'level' above 0 and at most 1");
        }

        if (kind == InstructionKind.Opinion && !(Level is >= -1.0 and <= 1.0)) throw Fault("needs a 'level' from -1 to 1");

        if (Over is CasusBelli.Unknown or CasusBelli.RelicClaim or CasusBelli.Homage)
        {
            throw Fault($"'over' cannot be {Over}: nothing written says which relic, or why");
        }

        if (kind == InstructionKind.Values) CheckValues();
        if (other is not null) CheckFacts(people, other, kind);
    }

    private void CheckDates(InstructionKind kind)
    {
        bool range = From.HasValue || To.HasValue;
        if (At.HasValue && range) throw Fault("takes 'at' or 'from' and 'to', not both");
        if (From.HasValue != To.HasValue) throw Fault("needs both 'from' and 'to'");
        if (!At.HasValue && !range) throw Fault("needs a date: 'at', or 'from' and 'to'");
        if (range && From >= To) throw Fault("'from' must come before 'to'");
        if (Last > 0) throw Fault("dates count back from the end: -230, or 0 for the last year");

        bool lasts = kind is InstructionKind.Tension or InstructionKind.Truce or InstructionKind.Alliance;
        if (lasts && !range) throw Fault("lasts: use 'from' and 'to'");
        if (!lasts && range && kind != InstructionKind.War) throw Fault("happens in one year: use 'at'");
    }

    private void CheckValues()
    {
        if (Values is not { } v) throw Fault("needs 'values'");

        double?[] all = { v.Aggression, v.Expansionism, v.Piety, v.Tradition, v.Mercantile, v.Learning };
        if (Array.TrueForAll(all, value => value is null)) throw Fault("needs at least one of the six 'values'");
        if (Array.Exists(all, value => value is < 0.0 or > 1.0)) throw Fault("'values' must be from 0 to 1");
    }

    /// <summary>What is written outranks what is asked for, and the two are compared before any run.</summary>
    private void CheckFacts(AuthoredPeople people, AuthoredPeople other, InstructionKind kind)
    {
        for (int date = First; date <= Last; date++)
        {
            if ((AuthoredHistory.Apart(people, other, date) ?? AuthoredHistory.Apart(other, people, date)) is { } apart)
            {
                throw Fault($"contradicts fact '{apart}': the two have no contact");
            }
        }

        if (kind == InstructionKind.War)
        {
            string? barred = null;
            for (int date = First; date <= Last; date++)
            {
                barred = AuthoredHistory.BarsWar(people, attacks: true, date)
                    ?? AuthoredHistory.BarsWar(other, attacks: false, date);
                if (barred is null) return;
            }

            throw Fault($"contradicts fact '{barred}'");
        }

        if (kind is not (InstructionKind.Truce or InstructionKind.Alliance)) return;

        foreach ((AuthoredPeople writer, AuthoredPeople enemy) in new[] { (people, other), (other, people) })
        {
            foreach (AuthoredFact fact in writer.History?.Facts ?? Array.Empty<AuthoredFact>())
            {
                if (fact.Kind == FactKind.War && fact.With == enemy.Id && fact.At >= First && fact.At <= Last)
                {
                    throw Fault($"contradicts fact '{fact.Id}' of '{writer.Id}'");
                }
            }
        }
    }

    private void Against(AuthoredInstruction other)
    {
        if (With is null || !Joins(other.People, other.With ?? string.Empty)) return;
        if (First > other.Last || other.First > Last) return;

        // Sworn friends who are to hate each other: only the author knows which was meant. A war in
        // a window may still fall outside the peace, so it is let through and settled in the run.
        bool peace = Do is InstructionKind.Truce or InstructionKind.Alliance;
        bool otherPeace = other.Do is InstructionKind.Truce or InstructionKind.Alliance;
        AuthoredInstruction kept = peace ? this : other;
        AuthoredInstruction hostile = peace ? other : this;
        if (peace == otherPeace) return;

        if ((hostile.Do == InstructionKind.War && hostile.First >= kept.First && hostile.Last <= kept.Last)
            || (hostile.Do == InstructionKind.Tension && kept.Do == InstructionKind.Alliance))
        {
            throw Fault($"contradicts schedule '{other.Id}'");
        }
    }

    private void Only(string field, bool given, bool allowed)
    {
        if (given && !allowed) throw Fault($"'{field}' means nothing for {Do}");
    }

    private PeoplePackException Fault(string problem) => new($"schedule '{Id}': {problem}");
}
