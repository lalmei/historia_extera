using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>
/// Peoples of the steppe, the desert and the ice who move with the seasons (#428). Runs only with <see cref="WorldFeatures.Nomads"/>.
/// </summary>
/// <remarks>
/// <para>A realm whose first seat stands on steppe, in the desert or on tundra lives as the land asks, and so does one whose author
/// says so. A new place it founds on open land is the home ground of another community. A mine or a frontier post it founds is a town,
/// and so is a place by a desert river. Some of the places that a realm of towns founds on such land live this way too.</para>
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
    private const double MarketRange = 640.0, FurRange = 1200.0;

    /// <summary>How far a caravan's towns may be from its wells, and the least there must be between them.</summary>
    private const double CaravanRange = 2600.0, CaravanLeast = 900.0;
    private const int CaravanWaits = 8;

    /// <summary>With <see cref="WorldFeatures.Climate"/>, how much better or worse the harvests of this many years must be to change a way of life.</summary>
    private const int ClimateYears = 40;
    private const double ClimateTurn = 0.05;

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
        if (quarter == 0) Leave(world, state, now.Year);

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
            if (first && WayOf(world, realm, home) is { } way && way != PeopleWay.Settled) state.Cultures[realm.CultureId] = way;
            if (KindFor(world, state, realm, town, home, first) is { } kind) Begin(world, state, town, home, kind, year, null);
        }
    }

    private static bool Begin(WorldState world, NomadState state, Settlement town, Region home, CampKind kind, int year, string? why)
    {
        var camp = new HerdingCamp(town.Id, home.Id, kind, kind == CampKind.Reindeer ? Beast.Reindeer : BeastOf(home), year);
        Settle(world, state, camp, town);
        if (camp.Far.IsNone) return false;

        state.Camps[town.Id] = camp;
        town.Specialization = SettlementSpecialization.Pastoral;
        town.SpecializedYear ??= year;
        world.Chronicle.Record(
            year, EventKind.HerdersBegan, town.Id, obj: town.CivilizationId, location: camp.Far, data: Told(camp, why));
        return true;
    }

    /// <summary>What the events of a camp say it with. The steppe has the plain words.</summary>
    private static DetMap<string, string> Told(HerdingCamp camp, string? why = null, params (string, string)[] more)
    {
        why ??= camp.Kind switch { CampKind.Desert => "desert", CampKind.Reindeer => "reindeer", CampKind.Coast => "coast", _ => null };
        var words = new List<(string, string)>(more);
        if (why is not null) words.Insert(0, (Narration.VoiceDataKey, why));
        if (camp.Kind != CampKind.Coast) words.Add(("beasts", Beasts.Label(camp.Beast)));
        return Chronicle.Data(words.ToArray());
    }

    /// <summary>How the people of a new place live, or null when they live in a town.</summary>
    private static CampKind? KindFor(WorldState world, NomadState state, Civilization realm, Settlement town, Region home, bool first)
    {
        if (SiteCharacters.Purpose(town.Site) is not null) return null;
        bool written = Folklore.IsWritten(world, realm.Id), follows = state.Cultures.TryGetValue(realm.CultureId, out PeopleWay way);
        if (!follows)
        {
            // A tendency, not a law: some who come from towns live as the land asks, and some build a town there all the same.
            if (written || town.IsCapital || (home.Biome == Biome.Desert && NomadState.ByRiver(town))) return null;
            double odds = home.Biome switch { Biome.Steppe => 0.5, Biome.Desert or Biome.Tundra => 0.85, _ => 0.0 };
            if (odds == 0.0 || !world.Root.Fork(Stream, town.Id.ToDiscriminator()).Fork("way").Chance(odds)) return null;
        }
        else if (written && first)
        {
            return way switch
            {
                PeopleWay.Caravans => CampKind.Desert,
                PeopleWay.Ice => home.IsCoastal ? CampKind.Coast : CampKind.Reindeer,
                _ => CampKind.Steppe,
            };
        }
        else if ((!first && !IsOpen(home)) || (home.Biome == Biome.Desert && NomadState.ByRiver(town)))
        {
            // The water of the desert is where its peoples build.
            return null;
        }

        return KindOn(home);
    }

    private static CampKind KindOn(Region home) => home.Biome switch
    {
        Biome.Desert => CampKind.Desert,
        Biome.Tundra => home.IsCoastal ? CampKind.Coast : CampKind.Reindeer,
        _ => CampKind.Steppe,
    };

    /// <summary>What the author says of a written people, and the land for the others.</summary>
    private static PeopleWay? WayOf(WorldState world, Civilization realm, Region home) =>
        Folklore.IsWritten(world, realm.Id)
            ? world.Peoples!.WayOf(realm.Id)
            : home.Biome switch
            {
                Biome.Steppe => PeopleWay.Herding, Biome.Desert => PeopleWay.Caravans, Biome.Tundra => PeopleWay.Ice, _ => null,
            };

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
                    if (!MayGraze(world, state, camp, town, region)) continue;

                    // Cooler ground is fresh when the plain at home is burnt. Fewer herds on it are better than many.
                    double cool = DetMath.Clamp01((home.Temperature - region.Temperature) / 8.0);
                    double worth = NomadState.Worth(camp.Kind, region) / (1.0 + (0.7 * state.Camps.Values.Count(one => one.IsMoving && (one.Far == id || one.Near == id))));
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
    private static bool MayGraze(WorldState world, NomadState state, HerdingCamp camp, Settlement town, Region region)
    {
        if (NomadState.Worth(camp.Kind, region) < WorthGrazing) return false;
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
        if (camp.Kind == CampKind.Desert) Carry(world, state, camp, town, year, rng);

        // Those who come from towns began under a realm of towns, and that is no conquest.
        EntityId culture = world.Civilizations[town.CivilizationId].CultureId;
        bool own = state.Cultures.ContainsKey(culture) || culture == world.Civilizations[town.FoundedBy].CultureId;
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

        double lost = rng.NextDouble(0.25, 0.6) * (camp.Kind is CampKind.Reindeer or CampKind.Coast ? 0.5 : 1.0);
        camp.Herd *= 1.0 - lost;
        if (town.Tier < SettlementTier.Village) return;
        world.Chronicle.Record(
            year, EventKind.HerdsPerished, town.Id, obj: town.CivilizationId, location: camp.WinterId,
            data: Told(
                camp, camp.Kind == CampKind.Coast ? "coast" : cold ? "winter" : "drought",
                ("share", ((int)Math.Round(lost * 20.0) * 5).ToString(CultureInfo.InvariantCulture))));
    }

    /// <summary>Gives up the pastures that are closed to them now, and looks for others.</summary>
    private static void Lose(WorldState world, NomadState state, HerdingCamp camp, Settlement town, int year)
    {
        EntityId closed = EntityId.None;
        if (!camp.Near.IsNone && !MayGraze(world, state, camp, town, world.Regions[camp.Near])) camp.Near = EntityId.None;
        if (!camp.Far.IsNone && !MayGraze(world, state, camp, town, world.Regions[camp.Far]))
        {
            closed = camp.Far;
            camp.Far = EntityId.None;
        }

        bool without = camp.Far.IsNone;
        if (without || camp.Near.IsNone) Settle(world, state, camp, town);
        if (!closed.IsNone && !world.Regions[closed].Owner.IsNone)
        {
            world.Chronicle.Record(year, EventKind.PastureClosed, town.Id, obj: world.Regions[closed].Owner, location: closed, data: Ground(camp));
        }

        if (without && !camp.Far.IsNone)
        {
            world.Chronicle.Record(year, EventKind.PastureFound, town.Id, obj: town.CivilizationId, location: camp.Far, data: Ground(camp));
        }

        camp.ShutOutSince = camp.Far.IsNone ? camp.ShutOutSince ?? year : null;
    }

    private static DetMap<string, string>? Ground(HerdingCamp camp) =>
        camp.Kind == CampKind.Coast ? Chronicle.Data((Narration.VoiceDataKey, "coast")) : null;

    /// <summary>Goods between two far towns, for as long as both are there and the way to them is open.</summary>
    private static void Carry(WorldState world, NomadState state, HerdingCamp camp, Settlement town, int year, IRng rng)
    {
        if (camp.Road is { } road)
        {
            Settlement from = world.Settlements[road.FromId], to = world.Settlements[road.ToId];
            if (Reaches(world, state, town, from) && Reaches(world, state, town, to) && !Diplomacy.Closed(world, from.CivilizationId, to.CivilizationId))
            {
                road.ShutIn = null;
                return;
            }

            // A war stops them for a time. A town that is gone, or a way shut for years, is the end of it.
            road.ShutIn ??= year;
            if (from.IsActive && to.IsActive && year - road.ShutIn < CaravanWaits) return;
            road.ToYear = year;
            if (year - road.FromYear < 10) return;
            world.Chronicle.Record(
                year, EventKind.CaravanEnded, town.Id, obj: road.FromId, location: road.ToId,
                data: Chronicle.Data(("years", Chronicle.Years(year - road.FromYear))));
            return;
        }

        if (year - camp.StartYear < 5 || !rng.Fork("caravan").Chance(0.1)) return;
        List<Settlement> ends = world.Settlements.Where(other => Reaches(world, state, town, other)).ToList();
        (Settlement From, Settlement To)? best = null;
        double worth = 0.0;
        for (int i = 0; i < ends.Count; i++)
        {
            for (int j = i + 1; j < ends.Count; j++)
            {
                Settlement one = ends[i], other = ends[j];
                double apart = world.Distance(one.X, one.Z, other.X, other.Z);
                if (apart < CaravanLeast || Diplomacy.Closed(world, one.CivilizationId, other.CivilizationId)) continue;

                // Only a road that passes near their own wells is theirs to lead.
                double by = world.Distance(one.X, one.Z, town.X, town.Z) + world.Distance(town.X, town.Z, other.X, other.Z);
                if (by > apart * 1.8) continue;
                double value = DetMath.Sqrt((double)one.Population * other.Population) / by * (one.CivilizationId == other.CivilizationId ? 0.6 : 1.0);
                if (value > worth) (best, worth) = ((one, other), value);
            }
        }

        if (best is not { } ways) return;
        camp.Caravans.Add(new Caravan(ways.From.Id, ways.To.Id, year));
        world.Chronicle.Record(year, EventKind.CaravanBegan, town.Id, obj: ways.From.Id, location: ways.To.Id);
    }

    private static bool Reaches(WorldState world, NomadState state, Settlement town, Settlement other) =>
        other.IsActive && !other.CivilizationId.IsNone && other.Tier >= SettlementTier.Village && state.Moving(other.Id) is null
        && world.Distance(town.X, town.Z, other.X, other.Z) <= CaravanRange && !Diplomacy.Closed(world, town.CivilizationId, other.CivilizationId);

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
        double nearest = camp.Kind is CampKind.Reindeer or CampKind.Coast ? FurRange : MarketRange;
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
            year, EventKind.HerdersAtMarket, town.Id, obj: best.Id, location: best.RegionId, data: Told(camp));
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
        Region home = world.Regions[camp.WinterId];
        if (home.Fertility >= 0.5 && rng.Chance(0.012)) return SettledFor.GoodLand;
        return home.Fertility >= 0.3 && Turn(world, home, year) >= ClimateTurn && rng.Chance(0.05) ? SettledFor.Climate : null;
    }

    /// <summary>How much the climate added to the harvests of a region or took from them, on average over a generation or two.</summary>
    private static double Turn(WorldState world, Region region, int year)
    {
        if (world.Features.Climate is not { } climate || climate.Warmth.Count < ClimateYears) return 0.0;
        double warmth = 0.0, rain = 0.0;
        for (int i = climate.Warmth.Count - ClimateYears; i < climate.Warmth.Count; i++) (warmth, rain) = (warmth + climate.Warmth[i], rain + climate.Rain[i]);
        return ClimateState.Shift(region, warmth / ClimateYears, rain / ClimateYears);
    }

    /// <summary>With <see cref="WorldFeatures.Climate"/>, small places on open land whose fields have failed for long follow their beasts.</summary>
    private static void Leave(WorldState world, NomadState state, int year)
    {
        if (world.Features.Climate is null || year % 5 != 0) return;
        foreach (Settlement town in world.Settlements.ToList())
        {
            if (!town.IsActive || town.IsCapital || town.IsFortified || town.Tier > SettlementTier.Village || !world.Civilizations.Contains(town.CivilizationId)) continue;
            Region home = world.Regions[town.RegionId];
            if (!IsOpen(home) || state.Camps.ContainsKey(town.Id) || SiteCharacters.Purpose(town.Site) is not null) continue;
            if (Folklore.Written(world, town) || (home.Biome == Biome.Desert && NomadState.ByRiver(town))) continue;
            if (Turn(world, home, year) > -ClimateTurn || !world.Root.Fork(Stream, town.Id.ToDiscriminator()).Fork("leave", year).Chance(0.12)) continue;
            Begin(world, state, town, home, KindOn(home), year, "climate");
        }
    }

    private static void GiveUp(WorldState world, HerdingCamp camp, Settlement town, SettledFor reason, int year)
    {
        camp.SettledYear = year;
        camp.Reason = reason;
        camp.At = camp.WinterId;
        camp.MarketId = EntityId.None;
        camp.MarketSince = null;
        if (camp.Road is { } road) road.ToYear = year;
        world.Chronicle.Record(
            year, EventKind.HerdersSettled, town.Id, obj: town.CivilizationId, location: camp.WinterId,
            data: Chronicle.Data(
                (Narration.VoiceDataKey, camp.Kind == CampKind.Coast ? "coast" : reason.ToString().ToLowerInvariant()),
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
        int hardest = 0, most = int.MinValue, easiest = 0, least = int.MaxValue;
        for (int one = 0; one < calendar.SeasonsPerYear; one++)
        {
            (int up, int down) = Days(local, calendar, one);
            if (down - up > most) (hardest, most) = (one, down - up);
            if (down - up < least) (easiest, least) = (one, down - up);
        }

        if (easiest == hardest) easiest = 2;
        EntityId mild = camp.Near.IsNone ? camp.WinterId : camp.Near;
        EntityId high = camp.Far.IsNone ? mild : camp.Far;
        // Everybody is home in the hardest quarter: a winter of 60 days can lie across two, and be less than half of both.
        // In the others a third of the quarter in summer is enough to be up there.
        camp.At = quarter == hardest || cold * 2 > calendar.DaysPerSeason ? camp.WinterId
            : warm * 3 >= calendar.DaysPerSeason ? high
            : mild;

        // Where the year is the same all through, the grass still has to rest.
        // Where it is cold all year long, the quarter with the least winter is the summer.
        if (camp.Kind is CampKind.Reindeer or CampKind.Coast && quarter == easiest && quarter != hardest) camp.At = high;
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
