using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// Who was at the bedside, and who was named when the plague came (#274).
/// </summary>
/// <remarks>
/// <para><b>Present, and changing nothing.</b> Premodern medicine rarely changed an outcome, and
/// making a town's apothecaries lower its plague deaths would be a calibration of the engine's
/// largest killer justified by nothing. So an apothecary here changes what the chronicle says and
/// not who dies: both records are written after the death or the toll they stand beside, neither
/// is read by anything, and nothing here draws a number. <c>ApothecaryTests</c> holds the claim
/// by burying the same people in the same years of the same causes with the records off.</para>
///
/// <para><b>Only where the craft is.</b> A town is attended when it keeps apothecaries — when
/// <see cref="Crafts.Supports"/> says so, which for a learned craft means somebody brought the
/// knowing there (see <see cref="Practices"/>). That is the whole of the craft's reach: a ruler who
/// dies in a town that never learned it dies without one, and the record says nothing, which is
/// the honest default rather than an absence to explain.</para>
///
/// <para><b>The company, and sometimes a name.</b> The apothecaries of a town are in its
/// population (see <see cref="Levies"/>), so the record always names the town's company and names
/// a person only when the record already holds one living there: the most senior of them, by
/// standing and then by years in the trade, with the earlier-born first on a tie. Chosen, never
/// drawn, so the line costs no stream a roll.</para>
/// </remarks>
public static class Apothecaries
{
    /// <summary>
    /// Writes the town's apothecaries into a notable death in bed, if the town keeps any.
    /// </summary>
    /// <remarks>
    /// <para>A deathbed is a death that came in bed — age, illness or plague. A battle, a blade, a
    /// rope, a wreck or a childbed is not attended by the apothecary in the record's eyes, and a
    /// poisoning is left out on purpose, because a line putting an apothecary beside it would read
    /// as an accusation the engine never made.</para>
    ///
    /// <para>Notable is the death's own judgement (see <see cref="Houses.Die"/>): a death in power,
    /// or one of an exceptional cause. Age and illness are never exceptional, so a deathbed here is
    /// a death in power — the dying ruler the record would have watched. Plague is left to
    /// <see cref="AtPlague"/>: a town's apothecaries are named once for the plague that reached
    /// it, not once for every victim it took, which would write the same presence into the
    /// chronicle hundreds of times a year. The dead must have been at home when it came, because
    /// the apothecaries of a town a ruler was travelling away from were not at his bedside.</para>
    /// </remarks>
    internal static void AtDeathbed(WorldState world, Figure figure, int year, DeathCause cause, bool notable)
    {
        if (!world.RecordsAttendance || !notable) return;
        if (cause is not (DeathCause.OldAge or DeathCause.Illness)) return;

        Settlement? town = Keeping(world, world.ResidenceOf(figure));
        if (town is null || figure.IsAwayAt(world.Now)) return;

        Figure? attending = Senior(world, town, figure.Id);

        world.Chronicle.Record(
            year,
            EventKind.DeathbedAttended,
            figure.Id,
            obj: attending?.Id ?? EntityId.None,
            location: town.Id,
            significance: Significance.Routine);
    }

    /// <summary>
    /// Writes the town's apothecaries into a plague's arrival, if the town keeps any.
    /// </summary>
    /// <remarks>
    /// Called once for each town a plague reaches, and once for the town it broke out in, which
    /// is the moment the chronicle already writes and the one that is naturally once per town per
    /// outbreak. After the toll and the hardship, so the line can be nothing but a record of it.
    /// </remarks>
    internal static void AtPlague(WorldState world, Settlement settlement, string plague, int year)
    {
        if (!world.RecordsAttendance) return;

        Settlement? town = Keeping(world, settlement.Id);
        if (town is null) return;

        Figure? attending = Senior(world, town, EntityId.None);

        world.Chronicle.Record(
            year,
            EventKind.PlagueAttended,
            town.Id,
            obj: attending?.Id ?? EntityId.None,
            location: town.RegionId,
            data: Chronicle.Data(("name", plague)),
            significance: Significance.Routine);
    }

    /// <summary>The living town at this id, if it keeps apothecaries now.</summary>
    private static Settlement? Keeping(WorldState world, EntityId id)
    {
        if (id.IsNone || !world.Settlements.Contains(id)) return null;

        Settlement town = world.Settlements[id];
        if (!town.IsActive) return null;

        return Crafts.Supports(world, town, Craft.Apothecary) ? town : null;
    }

    /// <summary>
    /// The most senior recorded apothecary at home in this town, or nobody.
    /// </summary>
    /// <remarks>
    /// Free of the trade: an apprentice is not who a household sent for. A master before a
    /// journeyman, then the longer in the trade, then the earlier-born — figures are walked in id
    /// order, which is birth order, and only a strictly better candidate replaces the one held.
    /// </remarks>
    private static Figure? Senior(WorldState world, Settlement town, EntityId except)
    {
        Figure? best = null;

        foreach (Figure candidate in world.LivingFigures)
        {
            if (!candidate.IsAlive || candidate.Craft != Craft.Apothecary) continue;
            if (candidate.Id == except || candidate.Grade < CraftGrade.Journeyman) continue;
            if (!world.IsPresentAt(candidate, town.Id, world.Now)) continue;

            if (best is null
                || candidate.Grade > best.Grade
                || (candidate.Grade == best.Grade && candidate.CraftYear < best.CraftYear))
            {
                best = candidate;
            }
        }

        return best;
    }
}
