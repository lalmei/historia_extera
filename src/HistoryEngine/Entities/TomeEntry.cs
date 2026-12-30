using HistoryEngine.Core;

namespace HistoryEngine.Entities;

/// <summary>What annals and realm chronicles can tell. Explicit values: part of the export format.</summary>
public enum TomeEntryKind
{
    /// <summary>A war the realm was in: its beginning, or its end for a war that began before these years.</summary>
    War = 0,

    /// <summary>Somebody came to power.</summary>
    Reign = 1,

    /// <summary>A new house took the throne.</summary>
    House = 2,

    /// <summary>A ruler was driven out.</summary>
    Deposed = 3,

    /// <summary>The capital moved.</summary>
    Seat = 4,

    /// <summary>A new faith, or a holy place.</summary>
    Faith = 5,

    /// <summary>A town rose.</summary>
    Revolt = 6,

    /// <summary>A sickness, over every town of a realm it came to.</summary>
    Plague = 7,

    /// <summary>A hunger, over every town of a realm and every year it lasted.</summary>
    Famine = 8,

    /// <summary>An earthquake, a flood, a storm.</summary>
    Disaster = 9,

    /// <summary>A town burned.</summary>
    Fire = 10,

    /// <summary>A town was sacked, held by an enemy or given back.</summary>
    Sack = 11,

    /// <summary>A siege that was given up.</summary>
    Siege = 12,

    /// <summary>Grain was taken to feed another town.</summary>
    Levy = 13,

    /// <summary>Homage was sworn, or no longer owed.</summary>
    Homage = 14,

    /// <summary>Two realms became allies.</summary>
    Alliance = 15,

    /// <summary>A horde came, or was paid.</summary>
    Horde = 16,

    /// <summary>A town was founded, or grew into a city.</summary>
    Town = 17,

    /// <summary>The place grew into a town or a city.</summary>
    Growth = 18,

    /// <summary>Walls were raised.</summary>
    Walls = 19,

    /// <summary>The place passed to another realm.</summary>
    Lord = 20,

    /// <summary>A library or a university was founded or lost.</summary>
    Letters = 21,

    /// <summary>A road was cut.</summary>
    Road = 22,

    /// <summary>A town was abandoned.</summary>
    Abandoned = 23,

    /// <summary>A realm came to its end.</summary>
    Fallen = 24,
}

/// <summary>One thing that happened in the years of a passage, told there or not (#209).</summary>
/// <remarks>
/// Written down with the passage, from what its writer could have told that day. It says nothing about how good the
/// book is: it lets a reader put the passage beside the record.
/// </remarks>
/// <param name="AboutId">The war, person, town, realm, faith or house it is about.</param>
/// <param name="Year">When it happened, whatever year the book gives.</param>
/// <param name="Until">The last year of a hunger or a sickness that lasted longer.</param>
/// <param name="Towns">How many towns a hunger or a sickness came to.</param>
/// <param name="Dead">How many the record says died of it.</param>
/// <param name="Told">Where the passage tells it, or null where it does not.</param>
public sealed record TomeEntry(
    TomeEntryKind Kind, EntityId AboutId, int Year, int? Until = null, int? Towns = null, int? Dead = null, TomeEntryText? Told = null);

/// <summary>The words of a passage that tell one thing.</summary>
/// <param name="Year">The year the book gives.</param>
/// <param name="From">Where they begin in the text.</param>
/// <param name="Length">How many characters they are.</param>
public sealed record TomeEntryText(int Year, int From, int Length);
