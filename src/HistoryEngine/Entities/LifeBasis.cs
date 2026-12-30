namespace HistoryEngine.Entities;

/// <summary>What the writer of a life, a campaign account, journeys, annals or a chronicle had to go on. Explicit values: part of the export format.</summary>
/// <remarks>
/// It says how the writer came by the account, and never how true it is. A witness can be wrong and
/// a rumour right, and nothing in the world is placed to say which.
/// </remarks>
public enum LifeBasis
{
    /// <summary>The writer had a tie to the person, fought in the war or lived through the years, and wrote from memory.</summary>
    Witness = 0,

    /// <summary>The town kept works or papers on the subject, and the writer read them.</summary>
    Record = 1,

    /// <summary>Neither. What people said.</summary>
    Hearsay = 2,
}
