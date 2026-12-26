using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>Who held what, who lived where and what had happened, in any year of a finished history. For <see cref="Papers"/>.</summary>
internal sealed class PaperFacts
{
    private readonly WorldState _world;
    private readonly DetMap<EntityId, List<(Figure Who, OfficeHolding Office)>> _held = new();
    private readonly DetMap<EntityId, List<(int Year, EntityId Town)>> _capitals = new();
    private readonly DetMap<EntityId, List<HistoryEvent>> _towns = new();
    private readonly DetMap<EntityId, List<(int Year, EntityId Spouse)>> _weddings = new();
    private readonly DetMap<EntityId, HistoryEvent> _deaths = new();
    private readonly DetMap<EntityId, List<HistoryEvent>> _cessions = new();
    private readonly DetMap<EntityId, List<HistoryEvent>> _battles = new();
    private readonly DetMap<EntityId, List<HistoryEvent>> _journeys = new();

    internal PaperFacts(WorldState world)
    {
        _world = world;
        foreach (Figure figure in world.Figures)
        {
            foreach (OfficeHolding office in figure.Offices)
            {
                if (office.Kind is not (OfficeKind.Ruler or OfficeKind.Regent or OfficeKind.Governor or OfficeKind.HighPriest or OfficeKind.Marshal)) continue;
                Add(_held, office.Kind == OfficeKind.Governor ? office.ScopeId : office.CivilizationId, (figure, office));
            }
        }

        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            switch (entry.Kind)
            {
                case EventKind.FigureDied: _deaths[entry.Subject] = entry; break;
                case EventKind.JourneyMade: Add(_journeys, entry.Subject, entry); break;
                case EventKind.RegionCeded: Add(_cessions, entry.Subject, entry); break;
                case EventKind.BattleFought or EventKind.SiegeBegan or EventKind.SiegeLifted: Add(_battles, entry.Subject, entry); break;
                case EventKind.FigureMarried:
                    Add(_weddings, entry.Subject, (entry.Year, entry.Object));
                    Add(_weddings, entry.Object, (entry.Year, entry.Subject));
                    break;
                case EventKind.CivilizationFounded or EventKind.CapitalMoved when entry.Location.Kind == EntityKind.Settlement:
                    Add(_capitals, entry.Subject, (entry.Year, entry.Location));
                    break;
                case EventKind.TownBurned or EventKind.SettlementSacked or EventKind.SettlementFamine or EventKind.PlagueBegan or EventKind.PlagueSpread
                    or EventKind.DisasterStruck or EventKind.WaterSickened or EventKind.SettlementAbandoned or EventKind.HouseOfLettersLost:
                    EntityId town = entry.Kind == EventKind.HouseOfLettersLost ? entry.Location : entry.Subject;
                    if (town.Kind == EntityKind.Settlement) Add(_towns, town, entry);
                    break;
            }
        }
    }

    private static void Add<T>(DetMap<EntityId, List<T>> map, EntityId key, T value)
    {
        if (key.IsNone) return;
        if (!map.TryGetValue(key, out List<T>? list)) map[key] = list = new List<T>();
        list!.Add(value);
    }

    /// <summary>The bad years of a town, in order.</summary>
    internal IReadOnlyList<HistoryEvent> Blows(EntityId town) =>
        _towns.TryGetValue(town, out List<HistoryEvent>? list) ? list! : Array.Empty<HistoryEvent>();

    /// <summary>The events of a battle, in order.</summary>
    internal IReadOnlyList<HistoryEvent> OfBattle(EntityId battle) =>
        _battles.TryGetValue(battle, out List<HistoryEvent>? list) ? list! : Array.Empty<HistoryEvent>();

    /// <summary>The event of a journey, or null.</summary>
    internal HistoryEvent? OfJourney(Figure figure, Journey journey) =>
        _journeys.TryGetValue(figure.Id, out List<HistoryEvent>? list)
            ? list!.Find(entry => entry.Year == journey.Year && entry.Location == journey.ToSettlementId) : null;

    /// <summary>Which realm held a town, as far as cessions tell.</summary>
    internal EntityId RealmOf(EntityId town, int year)
    {
        Settlement place = _world.Settlements[town];
        if (!_cessions.TryGetValue(place.RegionId, out List<HistoryEvent>? list)) return place.CivilizationId;
        EntityId realm = place.FoundedBy.IsNone ? place.CivilizationId : place.FoundedBy;
        foreach (HistoryEvent entry in list!)
            if (entry.Year <= year) realm = entry.Object;
        return realm;
    }

    internal HistoryEvent? DeathOf(EntityId figure) => _deaths.TryGetValue(figure, out HistoryEvent? entry) ? entry : null;

    /// <summary>Alive all through the year, and old enough to put a name to something.</summary>
    internal static bool Lives(Figure figure, int year) => figure.AgeIn(year) >= 16 && (figure.DeathYear is not int died || died > year);

    /// <summary>Who held an office of a realm, or governed a town, and could write in that year.</summary>
    internal (Figure Who, OfficeHolding Office)? Holder(EntityId scope, OfficeKind kind, int year)
    {
        if (!_held.TryGetValue(scope, out List<(Figure Who, OfficeHolding Office)>? list)) return null;
        for (int i = list!.Count - 1; i >= 0; i--)
        {
            (Figure who, OfficeHolding office) = list[i];
            if (office.Kind == kind && Covers(office, year) && Lives(who, year)) return (who, office);
        }

        return null;
    }

    internal static bool Covers(OfficeHolding office, int year) => office.FromYear <= year && (office.ToYear is not int to || to >= year);

    /// <summary>Whoever speaks for a realm: its ruler, or the regent of a child.</summary>
    internal (Figure Who, OfficeHolding Office)? Ruler(EntityId realm, int year) =>
        Holder(realm, OfficeKind.Ruler, year) ?? Holder(realm, OfficeKind.Regent, year);

    internal OfficeHolding? OfficeOf(Figure figure, int year)
    {
        OfficeHolding? best = null;
        foreach (OfficeHolding office in figure.Offices)
        {
            if (office.Kind is OfficeKind.Consort or OfficeKind.Merchant or OfficeKind.Noble || !Covers(office, year)) continue;
            if (best is null || office.Kind < best.Kind) best = office;
        }

        return best;
    }

    internal EntityId Capital(EntityId realm, int year)
    {
        EntityId town = EntityId.None;
        if (_capitals.TryGetValue(realm, out List<(int Year, EntityId Town)>? list))
        {
            foreach ((int from, EntityId seat) in list!)
                if (from <= year) town = seat;
        }

        return town.IsNone || !Stands(town, year) ? EntityId.None : town;
    }

    internal bool Stands(EntityId town, int year)
    {
        Settlement place = _world.Settlements[town];
        return place.FoundedYear <= year && (place.AbandonedYear is not int left || left > year);
    }

    internal EntityId Home(Figure figure, int year)
    {
        EntityId town = figure.BirthSettlementId;
        foreach (Residence one in figure.Residences)
            if (one.FromYear <= year) town = one.SettlementId;
        return town.IsNone || !Stands(town, year) ? EntityId.None : town;
    }

    internal Figure? Spouse(Figure figure, int year)
    {
        if (!_weddings.TryGetValue(figure.Id, out List<(int Year, EntityId Spouse)>? list)) return null;
        for (int i = list!.Count - 1; i >= 0; i--)
        {
            Figure other = _world.Figures[list[i].Spouse];
            if (list[i].Year < year && Lives(other, year)) return other;
        }

        return null;
    }

    internal bool WedBy(EntityId one, EntityId other, int year) =>
        _weddings.TryGetValue(one, out List<(int Year, EntityId Spouse)>? list) && list!.Exists(entry => entry.Spouse == other && entry.Year <= year);

    internal int? WeddingOf(EntityId one, EntityId other)
    {
        if (!_weddings.TryGetValue(one, out List<(int Year, EntityId Spouse)>? list)) return null;
        foreach ((int year, EntityId spouse) in list!)
            if (spouse == other) return year;
        return null;
    }

    internal IEnumerable<Figure> Children(Figure figure) => figure.ChildIds.Where(_world.Figures.Contains).Select(id => _world.Figures[id]);

    /// <summary>Those one may write to freely, the closest first: spouse, parents, grown children, brothers and sisters, friends.</summary>
    internal IEnumerable<Figure> Close(Figure figure, int year)
    {
        var seen = new List<EntityId> { figure.Id };
        IEnumerable<Figure> All()
        {
            if (Spouse(figure, year) is { } spouse) yield return spouse;
            foreach (EntityId id in figure.Parents())
                if (_world.Figures.Contains(id)) yield return _world.Figures[id];
            foreach (Figure child in Children(figure)) yield return child;
            foreach (EntityId id in figure.Parents())
            {
                if (!_world.Figures.Contains(id)) continue;
                foreach (Figure sibling in Children(_world.Figures[id])) yield return sibling;
            }

            foreach (FigureAffinity one in figure.Affinities)
            {
                bool trusted = one.Acts.Exists(act => act.Stage >= AffinityStage.Confidence && act.Year < year);
                if (trusted && (one.EndYear is not int end || end > year)) yield return _world.Figures[one.Other(figure.Id)];
            }
        }

        foreach (Figure one in All())
        {
            if (seen.Contains(one.Id) || !Lives(one, year) || Home(one, year).IsNone) continue;
            seen.Add(one.Id);
            yield return one;
        }
    }
}
