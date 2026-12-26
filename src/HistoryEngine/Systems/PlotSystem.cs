using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Hidden groups that act. Runs only with <see cref="WorldFeatures.Plots"/>.</summary>
/// <remarks>
/// <para><b>The chronicle says what a town could see</b>: somebody dead, a thing gone, grain where there should be none.
/// It names a group only once the group is found out. Who did the rest is kept in <see cref="PlotState"/> and
/// told by <see cref="Secrets"/>.</para>
///
/// <para><b>Rare, and never at the top.</b> A realm has at most one group at a time, a group acts about once in ten
/// years, and it never touches a ruler, an heir or a regent. A rising it stirs up is only more anger in the
/// town. <see cref="UnrestSystem"/> decides whether anybody rises.</para>
/// </remarks>
public sealed class PlotSystem : ISystem
{
    /// <summary>Yearly chance that a group begins in a realm that has none.</summary>
    private const double ArisingChance = 0.0055;

    private const double ActChance = 0.10;

    private const int RestYears = 6;

    private const int MostMembers = 5;

    /// <summary>What one act adds to what is whispered.</summary>
    private const double HeatOfAct = 0.17;

    private const double HeatRetention = 0.93;

    private const double StirredAnger = 0.20;

    public string Name => "plots";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;
        PlotState state = world.Features.Plots ??= new PlotState();
        IRng rng = world.Root.Fork(Name, year);

        for (int i = 0; i < state.All.Count; i++)
        {
            HiddenGroup group = state.All[i];
            if (group.EndedYear is null) Live(world, group, year, rng.Fork("group", i));
        }

        var realms = new List<Civilization>(world.ActiveCivilizations());
        foreach (Civilization realm in realms)
        {
            Arise(world, state, realm, year, rng.Fork("arise", realm.Id.ToDiscriminator()));
        }
    }

    // -----------------------------------------------------------------------
    // Beginnings
    // -----------------------------------------------------------------------

    private static void Arise(WorldState world, PlotState state, Civilization realm, int year, IRng rng)
    {
        if (year - realm.FoundedYear < 40 || HiddenGroups.OffLimits(world, realm.Id)) return;
        if (state.All.Exists(one => one.EndedYear is null && one.RealmId == realm.Id)) return;
        if (!rng.Fork("whether").Chance(ArisingChance)) return;

        var towns = new List<Settlement>();
        foreach (Settlement town in world.ActiveSettlementsOf(realm))
        {
            if (town.Tier >= SettlementTier.Town && !HiddenGroups.OffLimits(world, town)) towns.Add(town);
        }

        if (towns.Count == 0) return;
        Settlement home = rng.Fork("town").PickWeighted(towns, one => 0.3 + one.Fortunes.Grievance + one.Fortunes.Calamity + (one.IsCapital ? 0.5 : 0.0));

        HiddenGroupKind kind = KindFor(world, realm, home, rng.Fork("kind"));
        Figure? founder = Recruit(world, null, home, year, rng.Fork("founder"));
        if (founder is null) return;
        if (HiddenGroups.Fresh(kind, state.All.ConvertAll(one => one.Key), rng.Fork("name")) is not { } name) return;

        var group = new HiddenGroup(kind, name.Key, home.Id, realm.Id, year);
        group.Members[founder.Id] = year;
        if (Recruit(world, group, home, year, rng.Fork("second")) is { } second) group.Members[second.Id] = year;
        state.All.Add(group);
    }

    private static HiddenGroupKind KindFor(WorldState world, Civilization realm, Settlement town, IRng rng)
    {
        bool closed = false;
        foreach (War war in world.ActiveWars()) closed |= war.Involves(realm.Id);
        bool torn = !town.ReligionId.IsNone && !realm.StateReligionId.IsNone && town.ReligionId != realm.StateReligionId;
        HiddenGroupKind[] kinds = { HiddenGroupKind.Brotherhood, HiddenGroupKind.Smugglers, HiddenGroupKind.Cult, HiddenGroupKind.Cabal };
        return rng.PickWeighted(kinds, kind => kind switch
        {
            HiddenGroupKind.Brotherhood => 0.4 + town.Fortunes.Grievance + town.Fortunes.Weariness,
            HiddenGroupKind.Smugglers => 0.4 + (closed ? 0.8 : 0.0) + (Markets.Want(world, town) * 6.0),
            HiddenGroupKind.Cult => 0.3 + (torn ? 0.8 : 0.0) + town.Fortunes.Calamity,
            _ => town.IsCapital ? 0.9 : 0.1,
        });
    }

    /// <summary>Somebody grown who lives there and rules nothing.</summary>
    private static Figure? Recruit(WorldState world, HiddenGroup? group, Settlement town, int year, IRng rng)
    {
        var fit = new List<Figure>();
        foreach (Figure figure in world.LivingFigures)
        {
            if (!figure.IsAlive || figure.AgeIn(year) < 18 || figure.AgeIn(year) > 65) continue;
            if (world.ResidenceOf(figure) != town.Id || group?.Members.ContainsKey(figure.Id) == true) continue;
            if (Reigns(world, figure) || HiddenGroups.OffLimits(world, figure.Id)) continue;
            fit.Add(figure);
        }

        return fit.Count == 0 ? null : rng.PickWeighted(fit, one => 0.3 + one.Disposition.Independence + (one.DisgracedYear is null ? 0.0 : 0.6));
    }

    private static bool Reigns(WorldState world, Figure figure)
    {
        foreach (Civilization realm in world.ActiveCivilizations())
        {
            if (realm.CurrentRulerId == figure.Id || realm.HeirId == figure.Id || realm.RegentId == figure.Id) return true;
        }

        return figure.Holds(OfficeKind.Ruler) || figure.Holds(OfficeKind.Regent);
    }

    // -----------------------------------------------------------------------
    // The years between
    // -----------------------------------------------------------------------

    private static void Live(WorldState world, HiddenGroup group, int year, IRng rng)
    {
        Settlement town = world.Settlements[group.TownId];
        if (!town.IsActive)
        {
            Finish(group, year, HiddenGroupEnd.Scattered);
            return;
        }

        // A written people took the town. What happens there from now on is its author's.
        if (HiddenGroups.OffLimits(world, town))
        {
            Finish(group, year, HiddenGroupEnd.DiedOut);
            return;
        }

        if (group.UncoveredYear is not null)
        {
            Try(world, group, town, year, rng.Fork("trial"));
            return;
        }

        List<Figure> living = Living(world, group);
        if (living.Count == 0 || (year - group.Year > 30 && rng.Fork("tired").Chance(0.012)))
        {
            Finish(group, year, HiddenGroupEnd.DiedOut);
            return;
        }

        if (living.Count < MostMembers && rng.Fork("join").Chance(living.Count < 2 ? 0.25 : 0.06)
            && Recruit(world, group, town, year, rng.Fork("who")) is { } joined)
        {
            group.Members[joined.Id] = year;
        }

        group.Heat *= HeatRetention;
        if (group.Acts.Count > 0 && rng.Fork("found").Chance(group.Heat * 0.09))
        {
            Uncover(world, group, town, year);
            return;
        }

        if (year - group.LastAct < RestYears || !rng.Fork("act").Chance(ActChance)) return;
        if (Act(world, group, town, year, rng.Fork("deed")) is not { } act) return;
        group.Acts.Add(act);
        group.LastAct = year;
        group.Heat = DetMath.Clamp01(group.Heat + HeatOfAct);
    }

    private static List<Figure> Living(WorldState world, HiddenGroup group)
    {
        var living = new List<Figure>();
        foreach (EntityId id in group.Members.Keys)
        {
            if (world.Figures[id].IsAlive) living.Add(world.Figures[id]);
        }

        return living;
    }

    private static HiddenAct? Act(WorldState world, HiddenGroup group, Settlement town, int year, IRng rng)
    {
        double roll = rng.NextDouble();
        return group.Kind switch
        {
            HiddenGroupKind.Brotherhood => roll < 0.35 ? Kill(world, group, town, year, rng) : roll < 0.85 ? Stir(world, group, town, year, rng) : Steal(world, group, town, year, rng),
            HiddenGroupKind.Smugglers => Smuggle(world, group, town, year, rng) ?? (roll < 0.15 ? Steal(world, group, town, year, rng) : null),
            HiddenGroupKind.Cult => roll < 0.35 ? Steal(world, group, town, year, rng) : roll < 0.6 ? Kill(world, group, town, year, rng) : Stir(world, group, town, year, rng),
            _ => roll < 0.55 ? Kill(world, group, town, year, rng) : roll < 0.8 ? Steal(world, group, town, year, rng) : null,
        };
    }

    // -----------------------------------------------------------------------
    // What they do
    // -----------------------------------------------------------------------

    /// <summary>Somebody who holds a post in that realm, the nearer to home the likelier.</summary>
    private static HiddenAct? Kill(WorldState world, HiddenGroup group, Settlement town, int year, IRng rng)
    {
        var fit = new List<Figure>();
        foreach (Figure figure in world.LivingFigures)
        {
            if (!figure.IsAlive || figure.CivilizationId != town.CivilizationId || figure.AgeIn(year) < 18) continue;
            if (figure.CurrentOffice is null || group.Members.ContainsKey(figure.Id) || Reigns(world, figure)) continue;
            if (world.History?.Spares(figure, year) == true || HiddenGroups.OffLimits(world, figure.Id)) continue;
            EntityId home = world.ResidenceOf(figure);
            if (home.IsNone || !world.Settlements[home].IsActive || HiddenGroups.OffLimits(world, home)) continue;
            fit.Add(figure);
        }

        if (fit.Count == 0) return null;
        Figure target = rng.Fork("target").PickWeighted(fit, one => world.ResidenceOf(one) == town.Id ? 6.0 : 1.0);
        world.Chronicle.Record(year, EventKind.NightKilling, target.Id, location: world.ResidenceOf(target));
        Houses.Die(world, target, year, DeathCause.Assassination, "a knife in the dark");
        return new HiddenAct(year, EventKind.NightKilling, target.Id);
    }

    private static HiddenAct? Steal(WorldState world, HiddenGroup group, Settlement town, int year, IRng rng)
    {
        var fit = new List<Artifact>();
        foreach (Artifact work in world.Artifacts)
        {
            if (!work.IsExtant || work.Kind == ArtifactKind.Regalia || work.HolderId.IsNone) continue;
            Settlement holder = world.Settlements[work.HolderId];
            if (holder.CivilizationId != town.CivilizationId || !holder.IsActive) continue;
            if (HiddenGroups.OffLimits(world, holder) || HiddenGroups.OffLimits(world, work.Id)) continue;
            fit.Add(work);
        }

        if (fit.Count == 0) return null;
        Artifact taken = rng.Fork("thing").PickWeighted(fit, one => one.HolderId == town.Id ? 5.0 : 1.0);
        EntityId from = taken.HolderId;
        taken.Lose(year, "carried off in the night", LossFate.Taken);
        world.Chronicle.Record(year, EventKind.ThingStolen, taken.Id, location: from);
        return new HiddenAct(year, EventKind.ThingStolen, taken.Id);
    }

    /// <summary>Grain into a town of the realm that is short of it. Bread is cheaper there for a while, and people are less angry.</summary>
    private static HiddenAct? Smuggle(WorldState world, HiddenGroup group, Settlement town, int year, IRng rng)
    {
        var fit = new List<Settlement>();
        foreach (Settlement one in world.ActiveSettlementsOf(world.Civilizations[town.CivilizationId]))
        {
            if (one.Tier < SettlementTier.Village || HiddenGroups.OffLimits(world, one)) continue;
            if (one.Fortunes.Calamity > 0.06 || Markets.Want(world, one) > 0.0) fit.Add(one);
        }

        if (fit.Count == 0) return null;
        Settlement fed = rng.Fork("where").PickWeighted(fit, one => one.Id == town.Id ? 5.0 : 1.0);
        fed.Fortunes.Ease(0.15);
        if (world.Features.Markets?.Towns.TryGetValue(fed.Id, out TownMarket? market) == true) market!.Prices[(int)Good.Grain] *= 0.75;
        world.Chronicle.Record(year, EventKind.GoodsSmuggled, fed.Id);
        return new HiddenAct(year, EventKind.GoodsSmuggled, fed.Id);
    }

    private static HiddenAct? Stir(WorldState world, HiddenGroup group, Settlement town, int year, IRng rng)
    {
        if (world.History?.Forbids(town.CivilizationId, Prohibition.Revolt, year) == true) return null;
        town.Fortunes.StirredUp(StirredAnger);
        world.Chronicle.Record(year, EventKind.RisingStirred, town.Id, obj: town.CivilizationId);
        return new HiddenAct(year, EventKind.RisingStirred, town.Id);
    }

    // -----------------------------------------------------------------------
    // Endings
    // -----------------------------------------------------------------------

    private static void Uncover(WorldState world, HiddenGroup group, Settlement town, int year)
    {
        group.UncoveredYear = year;
        world.Chronicle.Record(
            year,
            EventKind.GroupUncovered,
            town.Id,
            obj: town.CivilizationId,
            data: Chronicle.Data(("group", HiddenGroups.NameOf(group.Key)), ("years", Chronicle.Years(year - group.Year))));
    }

    private static void Try(WorldState world, HiddenGroup group, Settlement town, int year, IRng rng)
    {
        Figure? caught = null;
        foreach (Figure member in Living(world, group))
        {
            // Whoever has since come to a throne, moved away or is written to live is not in the dock.
            if (Reigns(world, member) || world.ResidenceOf(member) != town.Id || world.History?.Spares(member, year) == true) continue;
            caught = member;
            break;
        }

        int dead = Math.Min(rng.NextInt(1, 6), town.Population);
        Civilization realm = world.Civilizations[town.CivilizationId];
        town.Population -= dead;
        realm.Population = Math.Max(0, realm.Population - dead);
        world.Chronicle.Record(
            year,
            EventKind.GroupTried,
            town.Id,
            obj: caught?.Id ?? EntityId.None,
            data: Chronicle.Data(
                ("group", HiddenGroups.NameOf(group.Key)),
                ("dead", dead == 1 ? "one person" : dead.ToString(CultureInfo.InvariantCulture) + " people")));
        if (caught is not null) Houses.Die(world, caught, year, DeathCause.Execution, "for what was done in secret");
        Finish(group, year, HiddenGroupEnd.Uncovered);
    }

    private static void Finish(HiddenGroup group, int year, HiddenGroupEnd end)
    {
        group.EndedYear = year;
        group.End = end;
    }
}
