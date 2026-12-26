using HistoryEngine.Core;

namespace HistoryEngine.Entities;

/// <summary>A standing in the world of letters. Explicit values — part of the export format.</summary>
/// <remarks>
/// The names are functional. What a realm calls each rung is <see cref="Culture.LettersTitle"/>.
/// </remarks>
public enum LettersRung
{
    /// <summary>Not of letters.</summary>
    None = 0,

    /// <summary>Copies what others wrote. What taking to letters makes somebody.</summary>
    Copyist = 1,

    /// <summary>Has served, and lives in a town with something to write down.</summary>
    Secretary = 2,

    /// <summary>Has charge of a library. The first rung that is a post.</summary>
    Keeper = 3,

    /// <summary>Teaches at a university.</summary>
    Master = 4,

    /// <summary>Has charge of a university.</summary>
    Rector = 5,
}

/// <summary>One stage of a career in letters, from the year it began to the year it ended (#242).</summary>
/// <remarks>
/// <para><b>Unlike <see cref="RankStep"/>, it can be lost.</b> A post is in a house, and goes when the house
/// goes or its holder does. They are a secretary again, on a step of its own, so the last step is always
/// where they stand and the ones before it say how high they once were.</para>
/// </remarks>
/// <param name="Title">What the realm called it in the year it began.</param>
/// <param name="HouseId">The house the post is in, or none for the two lower rungs.</param>
public sealed record LettersStep(LettersRung Rung, string Title, EntityId HouseId, int FromYear)
{
    /// <summary>The year they rose from it or lost it. Null on the last step, even after a death.</summary>
    public int? ToYear { get; private set; }

    /// <summary>How a post was lost, in prose, or null for a step somebody rose from.</summary>
    public string? Cause { get; private set; }

    internal void End(int year, string? cause)
    {
        if (ToYear is not null) throw new InvalidOperationException($"{Title} has already ended.");

        ToYear = year;
        Cause = cause;
    }
}

/// <summary>Where the author of a book stood in letters in the year it was written (#242).</summary>
public sealed record TomeAuthorship(LettersRung Rung, string Title, EntityId HouseId);
