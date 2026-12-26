using HistoryEngine.Core;

namespace HistoryEngine.Entities;

/// <summary>One thing an account says of a life, in the words a later account can take up.</summary>
/// <param name="Text">
/// What follows "wanted" for a motive, what follows the year for a turn of a life, and a whole sentence
/// for an ending.
/// </param>
/// <param name="Year">The year this account gives, which need not be the year the chronicle holds.</param>
public sealed record ToldFact(string Text, IReadOnlyList<EntityId> References, int? Year = null);

/// <summary>The few facts an account of a life leaves with whoever reads it (#239).</summary>
/// <remarks>
/// Kept because a retelling starts from what the older book said and not from what happened. Nothing
/// here says whether an account is right: two books are only ever compared with each other.
/// </remarks>
public sealed record LifeTold(ToldFact? Turn, ToldFact? Motive, EntityId CompanionId, ToldFact? Ending)
{
    public static LifeTold Nothing { get; } = new(null, null, EntityId.None, null);
}
