using HistoryEngine.Core;

namespace HistoryEngine.Entities;

/// <summary>What a house of letters is for. Explicit values — part of the export format.</summary>
public enum HouseOfLettersKind
{
    /// <summary>Shelves for what the monks of the place copy.</summary>
    MonasteryLibrary = 0,

    /// <summary>A house that keeps books.</summary>
    Library = 1,

    /// <summary>A house that keeps books and teaches from them.</summary>
    University = 2,
}

/// <summary>How a house of letters came to an end. Explicit values — part of the export format.</summary>
public enum HouseOfLettersEnd
{
    /// <summary>Burned or pulled down, with some of its works or all of them.</summary>
    Destroyed = 0,

    /// <summary>Left standing in a town nobody lived in any more.</summary>
    Abandoned = 1,

    /// <summary>Taken into a greater house in the same town. Nothing was lost.</summary>
    Raised = 2,
}

/// <summary>How a house of letters looks, composed once when it was founded.</summary>
/// <remarks>
/// Stored for the reason a holy site's description is: a hall raised in a fishing village keeps the
/// smell of tar after the town has become a city.
/// </remarks>
public sealed record HouseOfLettersDescription(
    SacredTradition Tradition,
    string Building,
    string Shelves,
    string Atmosphere);

/// <summary>A place founded to keep books, and in the greatest case to teach from them (#241).</summary>
/// <remarks>
/// <para><b>A record for learning and nothing else.</b> It is not the first of a general record for
/// public buildings. The next one somebody wants should get a record of its own.</para>
///
/// <para><b>One stands in a town at a time.</b> A greater house takes in the lesser one, whose record
/// ends that year, so the shelves of a town always belong to one house.</para>
///
/// <para><b>It keeps every work in its town.</b> Which works those are is read from where the works are,
/// never listed here, so the two cannot disagree.</para>
/// </remarks>
public sealed class HouseOfLetters
{
    public HouseOfLetters(
        EntityId id,
        string name,
        HouseOfLettersKind kind,
        EntityId settlementId,
        EntityId regionId,
        EntityId patronId,
        int foundedYear,
        HouseOfLettersDescription description,
        EntityId holySiteId = default,
        EntityId formerId = default)
    {
        Id = id;
        Name = name;
        Kind = kind;
        SettlementId = settlementId;
        RegionId = regionId;
        PatronId = patronId;
        FoundedYear = foundedYear;
        Description = description;
        HolySiteId = holySiteId.IsNone ? EntityId.None : holySiteId;
        FormerId = formerId.IsNone ? EntityId.None : formerId;
    }

    public EntityId Id { get; }

    public string Name { get; }

    public HouseOfLettersKind Kind { get; }

    public EntityId SettlementId { get; }

    public EntityId RegionId { get; }

    /// <summary>Whoever carried the founding through.</summary>
    public EntityId PatronId { get; }

    /// <summary>The monastery whose library it is, or none.</summary>
    public EntityId HolySiteId { get; }

    /// <summary>The lesser house it took in, or none when it began with nothing before it.</summary>
    public EntityId FormerId { get; }

    public int FoundedYear { get; }

    public HouseOfLettersDescription Description { get; }

    public int? EndYear { get; private set; }

    /// <summary>What ended it, in the words the chronicle uses, or null while it stands.</summary>
    public string? EndCause { get; private set; }

    public HouseOfLettersEnd? Ending { get; private set; }

    public bool IsStanding => EndYear is null;

    internal void End(int year, HouseOfLettersEnd ending, string cause)
    {
        if (!IsStanding) throw new InvalidOperationException($"{Name} has already ended.");

        EndYear = year;
        Ending = ending;
        EndCause = cause;
    }

    public override string ToString() => $"{Id} {Name} ({Kind})";
}
