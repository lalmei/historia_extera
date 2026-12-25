using HistoryEngine.Core;
using HistoryEngine.World;

namespace HistoryEngine.Serialization;

/// <summary>Realms under other realms, and companies that fight for pay.</summary>
public sealed record ExportVassals(
    IReadOnlyList<ExportHomage> Homages,
    IReadOnlyList<ExportBannerCall> Calls,
    IReadOnlyList<ExportCompany> Companies)
{
    internal static ExportVassals? Of(WorldState world)
    {
        if (world.Features.Vassals is not { } state) return null;

        return new ExportVassals(
            state.Homages.Select(homage => new ExportHomage(
                homage.VassalId,
                homage.OverlordId,
                homage.Since,
                homage.Until,
                homage.Cause,
                homage.IsOpen ? null : homage.End,
                Known(homage.WarId),
                Known(homage.DefianceWarId))).ToList(),
            state.Calls.Select(call => new ExportBannerCall(call.WarId, call.RealmId, call.ForId, call.AsVassal)).ToList(),
            state.Companies.Select(company => new ExportCompany(
                company.Name,
                company.OriginId,
                company.RaisedAtId,
                company.BaseId,
                company.RaisedYear,
                company.EndedYear,
                company.Ending,
                company.PeakMen,
                company.Men,
                company.Standing,
                company.Captains.Select(one => new ExportCaptaincy(one.FigureId, one.From)).ToList(),
                company.Contracts.Select(work => new ExportContract(
                    work.EmployerId, work.WarId, work.From, work.To, work.LeftUnpaid)).ToList())).ToList());
    }

    private static EntityId? Known(EntityId id) => id.IsNone ? null : id;
}

/// <summary>One realm sworn to another. Still sworn without an <paramref name="Until"/>.</summary>
/// <param name="WarId">The lost war that ended in the oath.</param>
/// <param name="DefianceWarId">The war the overlord began when the tribute stopped.</param>
public sealed record ExportHomage(
    EntityId VassalId,
    EntityId OverlordId,
    int Since,
    int? Until,
    HomageCause Cause,
    HomageEnd? End,
    EntityId? WarId,
    EntityId? DefianceWarId);

/// <summary>A realm that entered a war for an oath's sake.</summary>
/// <param name="ForId">The overlord it followed, or, with no <paramref name="AsVassal"/>, the vassal it came to defend.</param>
public sealed record ExportBannerCall(EntityId WarId, EntityId RealmId, EntityId ForId, bool AsVassal);

public sealed record ExportCompany(
    string Name,
    EntityId OriginId,
    EntityId RaisedAtId,
    EntityId BaseId,
    int RaisedYear,
    int? EndedYear,
    string? Ending,
    int PeakMen,
    int Men,
    CompanyStanding Standing,
    IReadOnlyList<ExportCaptaincy> Captains,
    IReadOnlyList<ExportContract> Contracts);

public sealed record ExportCaptaincy(EntityId FigureId, int From);

public sealed record ExportContract(EntityId EmployerId, EntityId WarId, int From, int? To, bool Unpaid);
