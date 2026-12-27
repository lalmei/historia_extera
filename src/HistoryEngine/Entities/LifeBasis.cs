namespace HistoryEngine.Entities;

/// <summary>What the writer of a life or a campaign account had to go on. Explicit values: part of the export format.</summary>
/// <remarks>
/// It says how the writer came by the account, and never how true it is. A witness can be wrong and
/// a rumour right, and nothing in the world is placed to say which.
/// </remarks>
public enum LifeBasis
{
    /// <summary>The writer had a tie to the person or fought in the war, and wrote from memory.</summary>
    Witness = 0,

    /// <summary>The town kept works that name the person, and the writer read them.</summary>
    Record = 1,

    /// <summary>Neither. What people said.</summary>
    Hearsay = 2,
}
