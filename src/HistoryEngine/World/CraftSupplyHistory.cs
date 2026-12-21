using System.Numerics;
using HistoryEngine.Entities;

namespace HistoryEngine.World;

/// <summary>A shortage observed when the population system measured a settlement's capacity.</summary>
/// <remarks>
/// `TradeSupportWithoutChange` holds the observation year's conditions fixed and gives the
/// same capacity component with the previous craft availability. When `InitialShortage` is
/// true, it instead compares with full availability because there is no previous observation.
/// `Unavailable` includes shortages already in force. Empty lists may be omitted on export.
/// </remarks>
public sealed record CraftSupplyChange(
    int Year,
    SettlementSpecialization Specialization,
    bool InitialShortage,
    IReadOnlyList<Craft>? Unavailable,
    IReadOnlyList<Craft>? BecameUnavailable,
    IReadOnlyList<Craft>? BecameAvailable,
    double TradeSupport,
    double TradeSupportWithoutChange);

/// <summary>One reading of the required crafts, with bits indexed into the requirement list.</summary>
internal readonly record struct CraftAvailability(Craft[] Required, uint Unavailable)
{
    public double Shortfall => Share(Unavailable);

    public double Share(uint missing) =>
        Required.Length == 0 ? 0.0 : (double)BitOperations.PopCount(missing) / Required.Length;

    public IReadOnlyList<Craft>? CraftsIn(uint mask)
    {
        if (mask == 0) return null;

        var crafts = new List<Craft>(BitOperations.PopCount(mask));
        for (int i = 0; i < Required.Length; i++)
        {
            if ((mask & (1u << i)) != 0) crafts.Add(Required[i]);
        }

        return crafts;
    }
}

/// <summary>Stores craft supply changes while leaving stable years out of the ledger.</summary>
internal sealed class CraftSupplyHistory
{
    private SettlementSpecialization? _lastSpecialization;
    private uint _lastUnavailable;
    private List<CraftSupplyChange>? _changes;

    public IReadOnlyList<CraftSupplyChange>? Changes => _changes;

    public void Observe(
        int year,
        SettlementSpecialization specialization,
        CraftAvailability availability,
        double fromTrade)
    {
        bool initial = _lastSpecialization != specialization;
        uint prior = initial ? 0 : _lastUnavailable;
        uint current = availability.Unavailable;
        _lastSpecialization = specialization;
        _lastUnavailable = current;
        if (prior == current) return;

        // The craft penalty scales the trade component linearly. Undo the actual penalty, then
        // apply the comparison penalty using the same harvest, routes and other modifiers.
        double comparison = fromTrade / Crafts.YieldFromCraftSupply(availability.Shortfall)
            * Crafts.YieldFromCraftSupply(availability.Share(prior));
        (_changes ??= new()).Add(new CraftSupplyChange(
            year,
            specialization,
            InitialShortage: initial,
            Unavailable: availability.CraftsIn(current),
            BecameUnavailable: initial ? null : availability.CraftsIn(current & ~prior),
            BecameAvailable: availability.CraftsIn(prior & ~current),
            TradeSupport: fromTrade,
            TradeSupportWithoutChange: comparison));
    }
}
