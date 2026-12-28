using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>
/// Peoples of the steppe who follow their herds (#428). Runs only with <see cref="WorldFeatures.Nomads"/>.
/// </summary>
/// <remarks>
/// <para>A realm whose first seat stands on steppe lives this way, and so does one whose author says so. A new place it
/// founds on open dry land is the winter ground of another community. A mine or a frontier post it founds is a town.</para>
/// <para>At the start of each quarter every community moves to where its beasts can graze. It is at home in the hardest quarter,
/// on the far pasture in summer or in the rains, and on nearer ground in between.</para>
/// </remarks>
public sealed class NomadSystem : ISystem
{
    private const string Stream = "nomads";

    /// <summary>How far from home a pasture may be, in regions.</summary>
    private const int Reach = 5;

    /// <summary>Grass a region needs before anybody drives herds to it.</summary>
    private const double WorthGrazing = 0.28;

    /// <summary>How far from their grounds herders go to a market, in world units.</summary>
    private const double MarketRange = 640.0;

    /// <summary>How fast a herd grows back, a year, while there is grass to spare.</summary>
    private const double HerdGrowth = 0.12;

    /// <summary>Side of the country one hard winter covers, in world units, and how often it comes.</summary>
    private const int WeatherSize = 512;
    private const double HardWinter = 0.022;
    private const double Drought = 0.12;

    /// <summary>Years before a people that moves can give it up: three generations.</summary>
    private const int Habit = 75;

    public string Name => Stream;

    public Cadence Cadence => Cadence.Seasonal;

    public void Tick(WorldState world, Stamp now)
    {
        NomadState state = world.Features.Nomads ??= new NomadState();
        int quarter = now.Day / world.Config.Calendar.DaysPerSeason;
        Ask(world, state, now.Year);

        for (int i = 0; i < state.Camps.Count; i++)
        {
            HerdingCamp camp = state.Camps.Values[i];
            Settlement town = world.Settlements[camp.TownId];
            if (!camp.IsMoving || !town.IsActive || town.CivilizationId.IsNone) continue;
            if (quarter == 0) Year(world, state, camp, town, now.Year);
            if (camp.IsMoving) Move(world, camp, quarter, now.Year);
        }
    }

    // ---- Who lives this way ----

    private static void Ask(WorldState world, NomadState state, int year)
    {
        int number = 0;
        foreach (Settlement town in world.Settlements)
        {
            if (number++ < state.Asked) continue;
            state.Asked = number;
            if (!town.IsActive || !world.Civilizations.Contains(town.CivilizationId)) continue;

            Civilization realm = world.Civilizations[town.CivilizationId];
            Region home = world.Regions[town.RegionId];
            bool first = realm.CapitalId == town.Id && town.FoundedYear == realm.FoundedYear;
            if (first && Follows(world, realm, home)) state.Cultures[realm.CultureId] = year;
            if (!state.Cultures.ContainsKey(realm.CultureId)) continue;
            if (!first && (!IsOpen(home) || SiteCharacters.Purpose(town.Site) is not null)) continue;

            var camp = new HerdingCamp(town.Id, home.Id, BeastOf(home), year);
            Settle(world, state, camp, town);
            if (camp.Far.IsNone) continue;

            state.Camps[town.Id] = camp;
            town.Specialization = SettlementSpecialization.Pastoral;
            town.SpecializedYear ??= year;
            world.Chronicle.Record(
                year, EventKind.HerdersBegan, town.Id, obj: realm.Id, location: camp.Far,
                data: Chronicle.Data(("beasts", Beasts.Label(camp.Beast))));
        }
    }

    /// <summary>What the author says of a written people, and the steppe for the others.</summary>
    private static bool Follows(WorldState world, Civilization realm, Region home) =>
        Folklore.IsWritten(world, realm.Id)
            ? world.Peoples!.WayOf(realm.Id) is PeopleWay.Herding
            : home.Biome == Biome.Steppe;

    private static bool IsOpen(Region region) =>
        region.Biome is Biome.Steppe or Biome.Savanna or Biome.Desert or Biome.Tundra
        || (region.Biome == Biome.Grassland && region.Rainfall < 0.5);

    private static Beast BeastOf(Region home) => Beasts.On(home) is Beast.Swine or Beast.Buffalo ? Beast.Cattle : Beasts.On(home);

    // ---- Pastures ----

    /// <summary>Finds a far and a near pasture where the camp has none. Costs no terrain samples.</summary>
    private static void Settle(WorldState world, NomadState state, HerdingCamp camp, Settlement town)
    {
        Region home = world.Regions[camp.WinterId];
        var steps = new DetMap<EntityId, int> { [home.Id] = 0 };
        var edge = new List<EntityId> { home.Id };
        var far = new List<(EntityId Id, double Worth)>();
        var near = new List<(EntityId Id, double Worth)>();
        for (int step = 1; step <= Reach; step++)
        {
            var next = new List<EntityId>();
            foreach (EntityId from in edge)
            {
                foreach (EntityId id in world.Regions[from].AdjacentRegions)
                {
                    if (steps.ContainsKey(id)) continue;
                    Region region = world.Regions[id];
                    if (!region.IsLand) continue;
                    steps[id] = step;
                    next.Add(id);
                    if (!MayGraze(world, state, town, region)) continue;

                    // Cooler ground is fresh when the plain at home is burnt. Fewer herds on it are better than many.
                    double cool = DetMath.Clamp01((home.Temperature - region.Temperature) / 8.0);
                    double worth = NomadState.Grass(region) / (1.0 + (0.7 * state.Camps.Values.Count(one => one.IsMoving && (one.Far == id || one.Near == id))));
                    double summer = worth * (1.0 + (0.6 * cool)) * (step == 1 ? 0.75 : 1.0) * (1.0 - (0.05 * step));
                    far.Add((id, summer));
                    if (step <= 2) near.Add((id, worth));
                }
            }

            edge = next;
        }

        if (camp.Far.IsNone) camp.Far = Best(far, camp.Near);
        if (camp.Near.IsNone) camp.Near = Best(near, camp.Far);
    }

    /// <summary>The first of the best, so that the walk outward decides between equals.</summary>
    private static EntityId Best(List<(EntityId Id, double Worth)> places, EntityId but)
    {
        EntityId best = EntityId.None;
        double worth = 0.0;
        foreach ((EntityId id, double one) in places)
        {
            if (id != but && one > worth) (best, worth) = (id, one);
        }

        return best;
    }

    /// <summary>Open grass that nobody has built a town on, and whose realm would let them pass.</summary>
    private static bool MayGraze(WorldState world, NomadState state, Settlement town, Region region)
    {
        if (NomadState.Grass(region) < WorthGrazing) return false;
        if (!region.Owner.IsNone && region.Owner != town.CivilizationId && Diplomacy.Closed(world, region.Owner, town.CivilizationId)) return false;
        foreach (Settlement other in world.Settlements)
        {
            if (other.IsActive && other.RegionId == region.Id && other.Id != town.Id && state.Moving(other.Id) is null) return false;
        }

        return true;
    }

    // ---- One year ----

    private static void Year(WorldState world, NomadState state, HerdingCamp camp, Settlement town, int year)
    {
        IRng rng = world.Root.Fork(Stream, camp.TownId.ToDiscriminator()).Fork("year", year);
        Graze(world, camp, town, year, rng);
        Lose(world, state, camp, town, year);
        Trade(world, state, camp, town, year);

        bool own = state.Cultures.ContainsKey(world.Civilizations[town.CivilizationId].CultureId);
        camp.RuledSince = own ? null : camp.RuledSince ?? year;
        if (WhySettle(world, camp, town, year, rng) is { } reason) GiveUp(world, camp, town, reason, year);
    }

    private static void Graze(WorldState world, HerdingCamp camp, Settlement town, int year, IRng rng)
    {
        Region home = world.Regions[camp.WinterId];
        double harvest = world.HarvestIn(home, year);
        double grass = DetMath.Lerp(0.72, 1.25, harvest);
        double room = 1.0 - (camp.Herd / grass);
        camp.Herd = DetMath.Clamp(camp.Herd * (1.0 + (HerdGrowth * room * (room < 0.0 ? 2.0 : 1.0))), 0.05, 1.3);

        LocalYear local = LocalYear.Of(home, world.Config.Calendar.DaysPerYear, world.Config.WorldSize, world.Config.Latitudes);
        int country = ((home.CenterZ / WeatherSize) * 4096) + (home.CenterX / WeatherSize);
        bool cold = local.Days(SeasonKind.Winter) * 4 >= world.Config.Calendar.DaysPerYear
            && world.Root.Fork("hard-winter", country).Fork("on", year).Chance(HardWinter);
        bool dry = !cold && HarvestModel.IsFamine(harvest) && rng.Chance(Drought);
        if (!cold && !dry) return;

        double lost = rng.NextDouble(0.25, 0.6);
        camp.Herd *= 1.0 - lost;
        if (town.Tier < SettlementTier.Village) return;
        world.Chronicle.Record(
            year, EventKind.HerdsPerished, town.Id, obj: town.CivilizationId, location: camp.WinterId,
            data: Chronicle.Data(
                (Narration.VoiceDataKey, cold ? "winter" : "drought"),
                ("beasts", Beasts.Label(camp.Beast)),
                ("share", ((int)Math.Round(lost * 20.0) * 5).ToString(CultureInfo.InvariantCulture))));
    }

    /// <summary>Gives up the pastures that are closed to them now, and looks for others.</summary>
    private static void Lose(WorldState world, NomadState state, HerdingCamp camp, Settlement town, int year)
    {
        EntityId closed = EntityId.None;
        if (!camp.Near.IsNone && !MayGraze(world, state, town, world.Regions[camp.Near])) camp.Near = EntityId.None;
        if (!camp.Far.IsNone && !MayGraze(world, state, town, world.Regions[camp.Far]))
        {
            closed = camp.Far;
            camp.Far = EntityId.None;
        }

        bool without = camp.Far.IsNone;
        if (without || camp.Near.IsNone) Settle(world, state, camp, town);
        if (!closed.IsNone && !world.Regions[closed].Owner.IsNone)
        {
            world.Chronicle.Record(year, EventKind.PastureClosed, town.Id, obj: world.Regions[closed].Owner, location: closed);
        }

        if (without && !camp.Far.IsNone)
        {
            world.Chronicle.Record(year, EventKind.PastureFound, town.Id, obj: town.CivilizationId, location: camp.Far);
        }

        camp.ShutOutSince = camp.Far.IsNone ? camp.ShutOutSince ?? year : null;
    }

    /// <summary>Finds a town to trade at on their way, and leaves it when the road to it is closed.</summary>
    private static void Trade(WorldState world, NomadState state, HerdingCamp camp, Settlement town, int year)
    {
        if (!camp.MarketId.IsNone)
        {
            Settlement known = world.Settlements[camp.MarketId];
            if (known.IsActive && !known.CivilizationId.IsNone && !Diplomacy.Closed(world, known.CivilizationId, town.CivilizationId)) return;
            camp.MarketId = EntityId.None;
            camp.MarketSince = null;
        }

        Settlement? best = null;
        double nearest = MarketRange;
        foreach (EntityId place in new[] { camp.WinterId, camp.Near, camp.Far })
        {
            if (place.IsNone) continue;
            Region region = world.Regions[place];
            foreach (Settlement other in world.Settlements)
            {
                if (!other.IsActive || other.CivilizationId.IsNone || other.Tier < SettlementTier.Village || state.Moving(other.Id) is not null) continue;
                double distance = world.Distance(region.CenterX, region.CenterZ, other.X, other.Z);
                if (distance >= nearest || Diplomacy.Closed(world, other.CivilizationId, town.CivilizationId)) continue;
                (best, nearest) = (other, distance);
            }
        }

        if (best is null) return;
        camp.MarketId = best.Id;
        camp.MarketSince = year;
        world.Chronicle.Record(
            year, EventKind.HerdersAtMarket, town.Id, obj: best.Id, location: best.RegionId,
            data: Chronicle.Data(("beasts", Beasts.Label(camp.Beast))));
    }

    // ---- Settling down ----

    private static SettledFor? WhySettle(WorldState world, HerdingCamp camp, Settlement town, int year, IRng rng)
    {
        if (camp.ShutOutSince is { } shut && year - shut >= 10) return SettledFor.NoPasture;
        if (year - camp.StartYear < Habit) return null;
        if (camp.Herd < 0.25 && rng.Chance(0.15)) return SettledFor.LostHerds;
        if (camp.RuledSince is { } ruled && year - ruled >= 50 && rng.Chance(0.04)) return SettledFor.Conquest;

        // A written people keeps the way its author gave it for as long as it rules itself.
        if (Folklore.Written(world, town)) return null;
        return world.Regions[camp.WinterId].Fertility >= 0.5 && rng.Chance(0.012) ? SettledFor.GoodLand : null;
    }

    private static void GiveUp(WorldState world, HerdingCamp camp, Settlement town, SettledFor reason, int year)
    {
        camp.SettledYear = year;
        camp.Reason = reason;
        camp.At = camp.WinterId;
        camp.MarketId = EntityId.None;
        camp.MarketSince = null;
        world.Chronicle.Record(
            year, EventKind.HerdersSettled, town.Id, obj: town.CivilizationId, location: camp.WinterId,
            data: Chronicle.Data(
                (Narration.VoiceDataKey, reason.ToString().ToLowerInvariant()),
                ("years", Chronicle.Years(year - camp.StartYear))));

        // What the place is known for from now on is for the ground to say. A capital's author may have said it already.
        town.Specialization = SettlementSpecialization.None;
    }

    // ---- The seasons ----

    /// <summary>The days of a quarter that are good on the far pastures, and those to be home in.</summary>
    private static (int Warm, int Cold) Days(LocalYear local, World.Calendar calendar, int quarter)
    {
        int warm = 0, cold = 0;
        for (int day = quarter * calendar.DaysPerSeason; day < (quarter + 1) * calendar.DaysPerSeason; day++)
        {
            SeasonKind season = local.On(day);
            if (season is SeasonKind.Summer or SeasonKind.Rains or SeasonKind.Thaw) warm++;
            else if (season is SeasonKind.Winter or SeasonKind.Dry) cold++;
        }

        return (warm, cold);
    }

    private static void Move(WorldState world, HerdingCamp camp, int quarter, int year)
    {
        World.Calendar calendar = world.Config.Calendar;
        LocalYear local = LocalYear.Of(world.Regions[camp.WinterId], calendar.DaysPerYear, world.Config.WorldSize, world.Config.Latitudes);
        (int warm, int cold) = Days(local, calendar, quarter);
        int hardest = 0, most = int.MinValue;
        for (int one = 0; one < calendar.SeasonsPerYear; one++)
        {
            (int up, int down) = Days(local, calendar, one);
            if (down - up > most) (hardest, most) = (one, down - up);
        }

        EntityId mild = camp.Near.IsNone ? camp.WinterId : camp.Near;
        EntityId high = camp.Far.IsNone ? mild : camp.Far;
        // Everybody is home in the hardest quarter: a winter of 60 days can lie across two, and be less than half of both.
        // In the others a third of the quarter in summer is enough to be up there.
        camp.At = quarter == hardest || cold * 2 > calendar.DaysPerSeason ? camp.WinterId
            : warm * 3 >= calendar.DaysPerSeason ? high
            : mild;

        // Where the year is the same all through, the grass still has to rest.
        if (local.Parts.Count == 1 && local.Parts[0].Kind != SeasonKind.Winter) camp.At = quarter switch { 0 => camp.WinterId, 2 => high, _ => mild };

        camp.ThisYear.Add(camp.At);
        if (quarter < calendar.SeasonsPerYear - 1) return;
        if (camp.ThisYear.Count == calendar.SeasonsPerYear
            && (camp.Years.Count == 0 || !camp.Years[^1].Quarters.SequenceEqual(camp.ThisYear)))
        {
            camp.Years.Add(new HerdingYear(year, camp.ThisYear.ToArray()));
        }

        camp.ThisYear.Clear();
    }
}
