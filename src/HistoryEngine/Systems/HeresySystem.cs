using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>Teachings a faith's own people hold against it. Runs only with <see cref="WorldFeatures.Heresies"/>.</summary>
/// <remarks>
/// <para>A schism in <see cref="ReligionSystem"/> happens in one year. A heresy is the long way there: an idea
/// taught in one town, carried along the roads, forbidden by a court, tried, put up with, taken in, forgotten,
/// or strong enough in the end to leave. What it says is always against something the faith really holds, so the
/// quarrel can be read off the faith's own page.</para>
///
/// <para>A people whose author gave it one closed faith has no heretics: what its people believe is written.</para>
/// </remarks>
public sealed class HeresySystem : ISystem
{
    /// <summary>Yearly chance for one town of ordinary readers under an ordinary faith.</summary>
    private const double ArisingChance = 0.00065;

    private const double SpreadChance = 0.055;

    /// <summary>A share under which nobody in the town is known to hold it.</summary>
    private const double Forgotten = 0.02;

    /// <summary>Share at which a town would rather leave than give it up.</summary>
    private const double Majority = 0.5;

    public string Name => "heresies";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;
        HeresyState state = world.Features.Heresies ??= new HeresyState();
        IRng rng = world.Root.Fork(Name, year);

        for (int i = 0; i < state.All.Count; i++)
        {
            Heresy heresy = state.All[i];
            if (heresy.EndedYear is null) Live(world, heresy, year, rng.Fork("heresy", i));
        }

        Arise(world, state, year, rng.Fork("arise"));
    }

    // -----------------------------------------------------------------------
    // Beginnings
    // -----------------------------------------------------------------------

    private static void Arise(WorldState world, HeresyState state, int year, IRng rng)
    {
        foreach (Settlement town in world.Settlements)
        {
            if (!town.IsActive || town.Tier < SettlementTier.Town || town.ReligionId.IsNone) continue;

            Religion faith = world.Religions[town.ReligionId];
            if (!faith.IsActive || faith.IsOnly || faith.SettlementIds.Count < 3) continue;
            if (state.All.Exists(one => one.EndedYear is null && one.FaithId == faith.Id)) continue;

            // People who read argue, people who suffer ask why, and an old faith has had time to be found wanting.
            double chance = ArisingChance
                * (0.5 + faith.Character.SchismProneness)
                * (0.7 + ((town.Literacy ?? 0.0) * 4.0))
                * (0.7 + town.Fortunes.Calamity + town.Fortunes.Grievance)
                * DetMath.InverseLerp(0.0, 80.0, year - faith.FoundedYear);
            if (!rng.Chance(chance)) continue;

            var claims = Claims(faith.Character);
            string claim = claims[rng.NextInt(claims.Count)];
            EntityId leader = Teacher(world, town, faith, year);
            var heresy = new Heresy(faith.Id, town.Id, leader, year, claim, rng.NextDouble(0.35, 1.45));
            heresy.Following[town.Id] = 0.08;
            heresy.Reached.Add(town.Id);
            heresy.PeakTowns = 1;
            state.All.Add(heresy);

            world.Chronicle.Record(
                year,
                EventKind.HeresyArose,
                faith.Id,
                obj: leader,
                location: town.Id,
                data: Chronicle.Data(("claim", claim)));
        }
    }

    /// <summary>What could be said against this faith, each read after "that".</summary>
    internal static List<string> Claims(FaithCharacter faith)
    {
        var claims = new List<string>
        {
            faith.Wealth switch
            {
                WealthPractice.Tithes => "nobody owes the priests a tithe",
                WealthPractice.Landed => "those who serve the holy should own no land",
                _ => "those who only beg have nothing to teach",
            },
            faith.Authority switch
            {
                AuthorityType.Hierarchical => "no priest stands above another",
                AuthorityType.Monastic => "a life behind walls pleases nobody",
                _ => "the faithful need one voice above them all",
            },
            faith.Prayer switch
            {
                PrayerCadence.Daily => "a prayer said by habit is not heard",
                PrayerCadence.Weekly => "every day is as holy as another",
                _ => "those who pray only at the feasts do not pray",
            },
        };

        if (faith.Clergy != ClergyAdmission.Open) claims.Add("anybody may lead the prayers");
        if (faith.CelibateClergy) claims.Add("those who serve the holy may marry");
        if (faith.Diet != DietaryRule.None) claims.Add("nothing that is eaten makes a person unclean");
        if (faith.Dress != DressCode.None) claims.Add("the holy looks at no one's clothes");
        claims.Add(faith.Afterlife switch
        {
            Afterlife.None => "something waits for the dead",
            Afterlife.Judgement => "no one is judged after death",
            Afterlife.Rebirth => "nobody comes back",
            Afterlife.Ancestral => "the dead hear nothing",
            _ => "each of the dead stays who they were",
        });
        if (faith.Dogma is DogmaEmphasis.Warfare or DogmaEmphasis.Dominion or DogmaEmphasis.Power)
        {
            claims.Add("no war is holy");
        }

        return claims;
    }

    /// <summary>The scribe, priest or other resident who would have said it, the eldest first.</summary>
    private static EntityId Teacher(WorldState world, Settlement town, Religion faith, int year)
    {
        Figure? best = null;
        int rank = -1;
        EntityId ruler = world.Civilizations[town.CivilizationId].CurrentRulerId;
        foreach (Figure figure in world.LivingFigures)
        {
            if (!figure.IsAlive || figure.ReligionId != faith.Id || figure.Id == ruler) continue;
            int age = figure.AgeIn(year);
            if (age < 20 || world.ResidenceOf(figure) != town.Id) continue;

            int own = age + (figure.Occupation is Occupation.Clergy or Occupation.Scribe ? 200 : 0);
            if (own <= rank) continue;
            rank = own;
            best = figure;
        }

        return best?.Id ?? EntityId.None;
    }

    // -----------------------------------------------------------------------
    // The years between
    // -----------------------------------------------------------------------

    private static void Live(WorldState world, Heresy heresy, int year, IRng rng)
    {
        Religion faith = world.Religions[heresy.FaithId];
        if (!faith.IsActive)
        {
            Finish(world, heresy, year, HeresyEnd.DiedOut, tell: false);
            return;
        }

        Grow(world, heresy, faith, rng.Fork("grow"));
        if (heresy.Following.Count == 0)
        {
            Finish(world, heresy, year, heresy.Trials > 0 ? HeresyEnd.PutDown : HeresyEnd.DiedOut, tell: true);
            return;
        }

        Spread(world, heresy, rng.Fork("spread"));
        Judge(world, heresy, faith, year, rng.Fork("judge"));
        if (heresy.Following.Count == 0) return;

        if (TakenIn(world, heresy, faith, year, rng.Fork("accept"))) return;
        Leave(world, heresy, faith, year, rng.Fork("leave"));
    }

    private static void Grow(WorldState world, Heresy heresy, Religion faith, IRng rng)
    {
        foreach (EntityId id in heresy.Following.Keys.ToArray())
        {
            Settlement town = world.Settlements[id];
            if (!town.IsActive || town.ReligionId != faith.Id)
            {
                heresy.Following.Remove(id);
                continue;
            }

            double share = heresy.Following[id];
            double pull = (0.075 * heresy.Appeal) - 0.02
                - (Forbids(world, heresy, town) ? 0.03 + (0.05 * faith.Character.Zealotry) : 0.0);
            share += (share * (1.0 - share) * pull) + (share * rng.NextDouble(-0.02, 0.02));
            if (share < Forgotten) heresy.Following.Remove(id);
            else heresy.Following[id] = Math.Min(0.95, share);
        }
    }

    private static bool Forbids(WorldState world, Heresy heresy, Settlement town) =>
        heresy.CondemnedBy.Contains(town.CivilizationId);

    private static void Spread(WorldState world, Heresy heresy, IRng rng)
    {
        foreach (EntityId id in heresy.Following.Keys.ToArray())
        {
            if (heresy.Following[id] < 0.2) continue;

            foreach (TradeRoute route in TradeRoutes.From(world, id))
            {
                if (!route.IsActive || !rng.Chance(SpreadChance * heresy.Appeal)) continue;

                EntityId next = route.Other(id);
                if (next.IsNone || heresy.Following.ContainsKey(next)) continue;
                Settlement town = world.Settlements[next];
                if (!town.IsActive || town.ReligionId != heresy.FaithId || town.Tier < SettlementTier.Village) continue;

                heresy.Following[next] = 0.05;
                if (!heresy.Reached.Contains(next)) heresy.Reached.Add(next);
            }
        }

        heresy.PeakTowns = Math.Max(heresy.PeakTowns, heresy.Following.Count);
    }

    // -----------------------------------------------------------------------
    // What the courts do
    // -----------------------------------------------------------------------

    private static void Judge(WorldState world, Heresy heresy, Religion faith, int year, IRng rng)
    {
        double zeal = faith.Character.Zealotry, patience = faith.Character.Tolerance;
        foreach (Civilization realm in world.ActiveCivilizations())
        {
            if (realm.StateReligionId != faith.Id) continue;

            // The town of this realm where it is strongest.
            Settlement? worst = null;
            double share = 0.0;
            foreach (KeyValuePair<EntityId, double> held in heresy.Following)
            {
                Settlement town = world.Settlements[held.Key];
                if (town.CivilizationId != realm.Id || held.Value <= share) continue;
                worst = town;
                share = held.Value;
            }

            if (worst is null) continue;

            if (!heresy.CondemnedBy.Contains(realm.Id))
            {
                if (share < 0.18 || !rng.Chance(DetMath.Clamp01(0.03 + (zeal * 0.12) - (patience * 0.08)))) continue;

                heresy.CondemnedBy.Add(realm.Id);
                world.Chronicle.Record(
                    year,
                    EventKind.HeresyForbidden,
                    realm.Id,
                    obj: faith.Id,
                    location: worst.Id,
                    data: Chronicle.Data(("claim", heresy.Claim)));
                continue;
            }

            if (share < 0.15 || year - heresy.LastTrial < 12 || !rng.Chance(0.02 + (zeal * 0.08))) continue;
            Try(world, heresy, realm, worst, share, year, rng);
        }
    }

    private static void Try(
        WorldState world, Heresy heresy, Civilization realm, Settlement town, double share, int year, IRng rng)
    {
        int dead = Math.Max(1, (int)(town.Population * share * rng.NextDouble(0.002, 0.012)));
        town.Population = Math.Max(0, town.Population - dead);
        realm.Population = Math.Max(0, realm.Population - dead);
        heresy.LastTrial = year;
        heresy.Trials++;
        heresy.Dead += dead;

        // Fear empties the meetings, or fills them.
        bool broken = rng.Chance(0.75);
        heresy.Following[town.Id] = broken ? share * 0.45 : Math.Min(0.95, share * 1.25);

        Figure? leader = heresy.LeaderId.IsNone ? null : world.Figures[heresy.LeaderId];
        bool caught = leader is { IsAlive: true } && world.ResidenceOf(leader) == town.Id
            && world.History?.Spares(leader, year) != true;

        world.Chronicle.Record(
            year,
            EventKind.HeresyTried,
            realm.Id,
            obj: caught ? leader!.Id : EntityId.None,
            location: town.Id,
            extra: new[] { heresy.FaithId },
            data: Chronicle.Data(("dead", dead == 1 ? "one person" : dead.ToString(CultureInfo.InvariantCulture) + " people")));
        if (caught) Houses.Die(world, leader!, year, DeathCause.Execution, "for teaching against the faith");
    }

    // -----------------------------------------------------------------------
    // Endings
    // -----------------------------------------------------------------------

    private static bool TakenIn(WorldState world, Heresy heresy, Religion faith, int year, IRng rng)
    {
        if (year - heresy.Year < 25 || heresy.Following.Count < 2) return false;

        double open = (faith.Character.Tolerance * 0.5) + (faith.Character.Syncretism * 0.5);
        if (open < 0.4 || !rng.Chance(0.03 * open)) return false;

        world.Chronicle.Record(
            year,
            EventKind.HeresyAccepted,
            faith.Id,
            location: Strongest(world, heresy).Id,
            data: Chronicle.Data(("claim", heresy.Claim), ("years", Chronicle.Years(year - heresy.Year))));
        Finish(world, heresy, year, HeresyEnd.Accepted, tell: false);
        return true;
    }

    private static void Leave(WorldState world, Heresy heresy, Religion faith, int year, IRng rng)
    {
        if (year - heresy.Year < 20) return;

        // Never the town the faith was born in: see ReligionSystem.
        var leaving = new List<Settlement>();
        foreach (KeyValuePair<EntityId, double> held in heresy.Following)
        {
            if (held.Value >= Majority && held.Key != faith.OriginSettlementId) leaving.Add(world.Settlements[held.Key]);
        }

        if (leaving.Count < 2 || leaving.Count >= faith.SettlementIds.Count || !rng.Chance(0.08)) return;

        Settlement first = Strongest(world, heresy);
        if (!leaving.Contains(first)) first = leaving[0];
        leaving.Remove(first);
        leaving.Insert(0, first);
        EntityId founder = heresy.LeaderId.IsNone ? EntityId.None : world.Figures[heresy.LeaderId].Id;
        heresy.BecameId = ReligionSystem.BreakAway(world, faith, leaving, founder, year, rng).Id;
        Finish(world, heresy, year, HeresyEnd.BecameFaith, tell: false);
    }

    private static Settlement Strongest(WorldState world, Heresy heresy)
    {
        EntityId best = heresy.OriginId;
        double share = -1.0;
        foreach (KeyValuePair<EntityId, double> held in heresy.Following)
        {
            if (held.Value <= share) continue;
            best = held.Key;
            share = held.Value;
        }

        return world.Settlements[best];
    }

    private static void Finish(WorldState world, Heresy heresy, int year, HeresyEnd end, bool tell)
    {
        heresy.EndedYear = year;
        heresy.End = end;
        heresy.Following.Clear();
        if (!tell) return;

        var data = Chronicle.Data(("claim", heresy.Claim), ("years", Chronicle.Years(year - heresy.Year)));
        if (end == HeresyEnd.PutDown) data[Narration.VoiceDataKey] = "putdown";
        world.Chronicle.Record(
            year,
            EventKind.HeresyEnded,
            heresy.FaithId,
            location: heresy.OriginId,
            data: data,
            significance: heresy.PeakTowns >= 3 ? Significance.Notable : Significance.Routine);
    }
}
