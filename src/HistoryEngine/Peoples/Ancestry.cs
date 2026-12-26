using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.World;

namespace HistoryEngine.Peoples;

/// <summary>A people of the history and those it comes from.</summary>
/// <param name="People">Its id in the pack, or null for a small realm of the earlier populations.</param>
/// <param name="Came">Nobody lived in its homeland: its ancestors came from the nearest country that had people.</param>
public sealed record Descent(string? People, Region Homeland, AncientPlace From, bool Came);

/// <summary>An earlier population that became part of a realm.</summary>
public sealed record Absorbed(int Culture, EntityId Realm, int Year, WayOfLife Life, int Since);

/// <summary>
/// Joins the first eras to the history: finds each people's ancestors, and settles what becomes of the others.
/// </summary>
/// <remarks>
/// <para>Nothing is moved to make a descent fit. Whoever lives in a people's homeland when the history
/// begins is its ancestor; a creation story its author wrote is told beside that and neither corrects
/// the other.</para>
///
/// <para>This never touches the author's peoples. The small realms are given less appetite for land
/// than anyone is rolled with, and are founded no earlier than the first written people, so that
/// centuries alone on the map do not make great powers of them.</para>
/// </remarks>
public sealed class Ancestry
{
    /// <summary>Enough to hold a country, too little to fill a continent.</summary>
    private const double SmallAmbition = 0.05;

    private const double LivableGround = 0.12;

    private readonly Prehistory _before;
    private readonly AuthoredOrigins _wish;
    private readonly List<Descent> _descents = new();
    private readonly List<Absorbed> _absorbed = new();
    private readonly List<(AncientPlace Place, Region Ground)> _left = new();

    private Ancestry(Prehistory before, AuthoredOrigins wish)
    {
        _before = before;
        _wish = wish;
    }

    public Prehistory Before => _before;

    /// <summary>The peoples of the pack in its order, then the small realms.</summary>
    public IReadOnlyList<Descent> Descents => _descents;

    public IReadOnlyList<Absorbed> Joined => _absorbed;

    internal static AuthoredValues SmallRealm { get; } = new() { Expansionism = SmallAmbition };

    /// <summary>Finds everyone's ancestors, and the homelands of the small realms.</summary>
    internal static Ancestry? Plan(WorldState world, PeoplePack pack, IReadOnlyList<Region> homelands, List<string> notes)
    {
        if (pack.Before is not { } before || pack.Origins is not { } wish) return null;

        var found = new Ancestry(before, wish);
        var taken = new List<int>();
        for (int i = 0; i < pack.Peoples.Count; i++)
        {
            Region home = homelands[i];
            AncientPlace nearest = found.Nearest(world, home, out bool here);
            found._descents.Add(new Descent(pack.Peoples[i].Id, home, nearest, !here));
            if (!taken.Contains(nearest.Culture)) taken.Add(nearest.Culture);
        }

        found.SeatSmallRealms(world, homelands, taken, notes);

        foreach (AncientPlace place in before.Places)
        {
            if (Ground(world, place) is { } ground) found._left.Add((place, ground));
        }

        return found;
    }

    private void SeatSmallRealms(
        WorldState world, IReadOnlyList<Region> homelands, List<int> taken, List<string> notes)
    {
        // Most people first; the file's own order settles a tie.
        var order = new List<int>();
        for (int i = 0; i < _before.Places.Count; i++) order.Add(i);
        order.Sort((a, b) =>
        {
            int most = _before.Places[b].People.CompareTo(_before.Places[a].People);
            return most != 0 ? most : a.CompareTo(b);
        });

        var seats = new List<Region>(homelands);
        double apart = world.Config.WorldSize / 6.0;
        int seated = 0;
        foreach (int index in order)
        {
            if (seated == _wish.Realms) break;

            AncientPlace place = _before.Places[index];
            if (taken.Contains(place.Culture) || Ground(world, place) is not { } ground) continue;
            if (ground.Habitability < LivableGround || Near(world, ground, seats, apart)) continue;
            if (WorldBuilder.IsDrowned(world, ground))
            {
                ground.FoundUnderWater(world.Terrain);
                continue;
            }

            taken.Add(place.Culture);
            seats.Add(ground);
            _descents.Add(new Descent(null, ground, place, false));
            seated++;
        }

        if (seated < _wish.Realms)
        {
            notes.Add(string.Create(CultureInfo.InvariantCulture,
                $"origins: room for {seated} small realms out of the {_wish.Realms} asked for"));
        }
    }

    private static bool Near(WorldState world, Region ground, List<Region> seats, double apart)
    {
        foreach (Region seat in seats)
        {
            if (world.DistanceSquared(ground.CenterX, ground.CenterZ, seat.CenterX, seat.CenterZ) < apart * apart)
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>
    /// Tells of the earlier populations whose country a realm has just taken. Once for each culture.
    /// </summary>
    internal void Follow(WorldState world, int year)
    {
        if (_wish.Rest != EarlierPeople.Absorbed) return;

        for (int i = 0; i < _left.Count; i++)
        {
            (AncientPlace place, Region ground) = _left[i];
            if (ground.Owner.IsNone || Known(world, place.Culture, ground.Owner)) continue;

            int since = place.Since + year - world.Config.StartYear;
            _absorbed.Add(new Absorbed(place.Culture, ground.Owner, year, place.Life, since));
            string who = place.Life switch
            {
                WayOfLife.Farming => "farmers",
                WayOfLife.Herding => "herders",
                _ => "gatherers",
            };
            // To the century: the first eras go by centuries, and the oldest dates are guesses.
            string years = Math.Max(100, (since + 50) / 100 * 100).ToString("N0", CultureInfo.InvariantCulture);
            world.Chronicle.Record(
                year,
                EventKind.HistoryWritten,
                ground.Owner,
                location: ground.Id,
                data: Chronicle.Data(
                    ("text", $"The {who} of this country, lived in for some {years} years, became part of {world.NameOf(ground.Owner)}."),
                    ("origin", place.Culture.ToString(CultureInfo.InvariantCulture))));
        }
    }

    /// <summary>Whether a population has joined somebody already, or is this realm's own.</summary>
    private bool Known(WorldState world, int culture, EntityId realm)
    {
        foreach (Absorbed one in _absorbed)
        {
            if (one.Culture == culture) return true;
        }

        for (int i = 0; i < _descents.Count; i++)
        {
            if (_descents[i].From.Culture == culture && world.Peoples!.RealmAt(i) == realm) return true;
        }

        return false;
    }

    private AncientPlace Nearest(WorldState world, Region home, out bool here)
    {
        AncientPlace best = _before.Places[0];
        double nearest = double.PositiveInfinity;
        foreach (AncientPlace place in _before.Places)
        {
            (double x, double z) = At(world, place);
            double distance = world.DistanceSquared(home.CenterX, home.CenterZ, x, z);
            if (distance >= nearest) continue;

            nearest = distance;
            best = place;
        }

        // Within the place itself, or one step off: the two grids do not share their lines.
        double reach = world.Config.WorldSize * Math.Max(_before.Cell.X, _before.Cell.Z) + world.Config.RegionSize;
        here = nearest <= reach * reach;
        return best;
    }

    private static (double X, double Z) At(WorldState world, AncientPlace place) =>
        (world.Config.Bounds.MinX + place.X * world.Config.Bounds.Width,
            world.Config.Bounds.MinZ + place.Z * world.Config.Bounds.Height);

    private static Region? Ground(WorldState world, AncientPlace place)
    {
        (double x, double z) = At(world, place);
        foreach (Region region in world.Regions)
        {
            if (region.Bounds.Contains((int)x, (int)z)) return region.IsLand ? region : null;
        }

        return null;
    }
}
