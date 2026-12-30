using HistoryEngine.Core;

namespace HistoryEngine.Entities;

/// <summary>What a book has wrong. Explicit values: part of the export format.</summary>
public enum TomeSlipKind
{
    /// <summary>A year that moved.</summary>
    Year = 0,

    /// <summary>A number of people that grew.</summary>
    Number = 1,

    /// <summary>The wrong side is said to have begun a war.</summary>
    Culprit = 2,

    /// <summary>The person is said to have wanted something else.</summary>
    Motive = 3,

    /// <summary>Somebody close to the person, or how a war or a revolt ended, is left out.</summary>
    Omission = 4,

    /// <summary>What one person did is given to another.</summary>
    Person = 5,
}

/// <summary>Why a book has something wrong. Explicit values: part of the export format.</summary>
public enum TomeSlipCause
{
    /// <summary>The writer remembered it badly.</summary>
    Memory = 0,

    /// <summary>The writer misread the books they worked from.</summary>
    Copying = 1,

    /// <summary>It changed as people told it.</summary>
    Retelling = 2,

    /// <summary>The writer took a side.</summary>
    Loyalty = 3,
}

/// <summary>One thing a book has wrong, and why (#425).</summary>
/// <remarks>
/// For whoever studies the engine or an export. The book itself does not know it, and nothing that shows the
/// book says so: the chronicle stands beside it, and the reader compares.
/// </remarks>
/// <param name="AboutId">What it is wrong about: a battle, a war, a person, a town, a realm. For <see cref="TomeSlipKind.Person"/>, whoever it really was.</param>
/// <param name="GivenToId">The person the book names in their place. Only for <see cref="TomeSlipKind.Person"/>.</param>
public sealed record TomeSlip(TomeSlipKind Kind, TomeSlipCause Cause, EntityId AboutId, EntityId? GivenToId = null);
