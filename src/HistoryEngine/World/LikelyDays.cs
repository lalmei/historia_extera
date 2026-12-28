using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// A likely day for what the record dates only by its year (#440).
/// </summary>
/// <remarks>
/// <para>Most of a year is worked out in its opening step, so nearly every birth, death and wedding says day 0. This reads the
/// finished log and gives such an event a day it could have had, from the seasons of its place. It is an estimate for a reader:
/// nothing in the simulation asks for it, and <see cref="HistoryEvent.Day"/> does not change.</para>
///
/// <para><b>What has no reason to fall on one day has none.</b> A birth has a day, and roads are built when the ground is open. A post, a
/// rank or an alliance could be of any time, and keeps the year alone.</para>
///
/// <para><b>Order.</b> The log is written in the order of cause and effect. Where one event has to follow another, its day does too
/// (<see cref="Follows"/>): nobody does anything before their birth or after their death, a child comes after the wedding, and a throne is
/// filled after it is empty. The rest is free, so that a father's journey does not put off a birth. An event that would have no
/// day left keeps the year alone.</para>
/// </remarks>
internal sealed class LikelyDays
{
    /// <summary>How long a throne waits for the next ruler.</summary>
    private const int Vacant = 30;

    /// <summary>A mother who died of a birth died within these many days of it.</summary>
    private const int Childbed = 20;

    private readonly WorldState _world;
    private readonly int _daysPerYear;
    private readonly DetMap<EntityId, LocalYear> _years = new();
    private readonly DetMap<EntityId, EntityId> _thrones = new();
    private readonly Dictionary<int, int> _days = new();

    /// <summary>How often the same thing was drawn already in the year being read.</summary>
    private readonly Dictionary<(EventKind, long, long, long), int> _drawn = new();

    private LikelyDays(WorldState world)
    {
        _world = world;
        _daysPerYear = world.Config.Calendar.DaysPerYear;
    }

    /// <summary>The estimates, by the id of the event.</summary>
    public static IReadOnlyDictionary<int, int> Of(WorldState world)
    {
        var likely = new LikelyDays(world);
        IReadOnlyList<HistoryEvent> events = world.Chronicle.Events;
        for (int from = 0; from < events.Count;)
        {
            int to = from + 1;
            while (to < events.Count && events[to].Year == events[from].Year) to++;
            likely.Year(events, from, to);
            from = to;
        }

        return likely._days;
    }

    /// <summary>
    /// Whether a day 0 is a real date for this kind: wars and new towns go by the quarters of the year.
    /// </summary>
    public static bool IsTimed(HistoryEvent entry) => entry.Day > 0 || entry.DataValue("season") is not null || entry.Kind is
        EventKind.WorldCreated or EventKind.CivilizationFounded or EventKind.SettlementFounded or EventKind.RegionClaimed or
        EventKind.BattleFought or EventKind.SiegeBegan or EventKind.SiegeLifted or EventKind.SettlementSacked or
        EventKind.SettlementOccupied or EventKind.PlagueBegan or EventKind.PlagueSpread or EventKind.HerdersAway or EventKind.HarvestLeftStanding or EventKind.WorldEnded;

    /// <summary>What an event is for one of those it is about, which decides what has to come before and after it.</summary>
    private enum Part
    {
        Other = 0,

        /// <summary>They were born.</summary>
        Birth = 1,

        /// <summary>They had a child.</summary>
        Child = 2,
        Death = 3,
        Wedding = 4,

        /// <summary>They travelled or moved.</summary>
        Road = 5,
        Throne = 6,
    }

    private const int Parts = 7;

    /// <summary>Whether what is written later about somebody also has to be later in the year.</summary>
    private static bool Follows(Part earlier, Part later) =>
        earlier is Part.Birth or Part.Death || later == Part.Death ||
        (earlier == Part.Wedding && later is Part.Road or Part.Child) ||
        (earlier == later && earlier is Part.Road or Part.Throne);

    private void Year(IReadOnlyList<HistoryEvent> events, int from, int to)
    {
        _drawn.Clear();

        // Backwards: the last day each event may have, from what is dated after it.
        var latest = new int[to - from];
        var before = new DetMap<EntityId, int[]>();
        int end = _daysPerYear - 1;
        for (int i = to - 1; i >= from; i--)
        {
            HistoryEvent entry = events[i];
            bool timed = IsTimed(entry);
            if (timed && entry.Kind == EventKind.WorldEnded) end = Math.Min(end, entry.Day);
            int last = end;
            foreach ((EntityId key, Part part) in About(entry))
            {
                if (!before.TryGetValue(key, out int[]? days)) continue;
                for (int other = 0; other < Parts; other++)
                {
                    if (Follows(part, (Part)other)) last = Math.Min(last, days![other]);
                }
            }

            latest[i - from] = last;
            if (!timed) continue;
            foreach ((EntityId key, Part part) in About(entry))
            {
                if (!before.TryGetValue(key, out int[]? days)) before[key] = days = Enumerable.Repeat(_daysPerYear, Parts).ToArray();
                days![(int)part] = Math.Min(days[(int)part], entry.Day);
            }
        }

        var after = new DetMap<EntityId, int[]>();
        var struck = new DetMap<EntityId, int>();
        for (int i = from; i < to; i++)
        {
            HistoryEvent entry = events[i];
            int first = 0;
            foreach ((EntityId key, Part part) in About(entry))
            {
                if (!after.TryGetValue(key, out int[]? days)) continue;
                for (int other = 0; other < Parts; other++)
                {
                    if (Follows((Part)other, part)) first = Math.Max(first, days![other]);
                }
            }

            int? day = IsTimed(entry) ? entry.Day : Draw(entry, first, latest[i - from], struck);
            if (day is { } on)
            {
                if (!IsTimed(entry)) _days[entry.Id] = on;
                foreach ((EntityId key, Part part) in About(entry))
                {
                    if (!after.TryGetValue(key, out int[]? days)) after[key] = days = new int[Parts];
                    days![(int)part] = Math.Max(days[(int)part], on);
                }

                if (entry.Kind == EventKind.DisasterStruck && entry.Extra is { } dead)
                {
                    foreach (EntityId one in dead) struck[one] = on;
                }
            }

            if (entry.Kind == EventKind.RulerCrowned && entry.Object.Kind == EntityKind.Civilization) _thrones[entry.Subject] = entry.Object;
        }
    }

    /// <summary>The people of an event and what it was for them, and the throne when it is about one.</summary>
    private IEnumerable<(EntityId Key, Part Part)> About(HistoryEvent entry)
    {
        foreach (EntityId id in entry.References())
        {
            if (id.Kind != EntityKind.Figure) continue;
            yield return (id, entry.Kind switch
            {
                EventKind.FigureBorn => id == entry.Subject ? Part.Birth : Part.Child,
                EventKind.FigureDied => id == entry.Subject ? Part.Death : Part.Other,
                EventKind.FigureMarried => Part.Wedding,
                EventKind.JourneyMade or EventKind.JourneyWaylaid or EventKind.FigureMoved => Part.Road,
                _ when IsOfTheThrone(entry.Kind) => Part.Throne,
                _ => Part.Other,
            });
        }

        if (IsOfTheThrone(entry.Kind))
        {
            if (entry.Object.Kind == EntityKind.Civilization) yield return (entry.Object, Part.Throne);
            else if (_thrones.TryGetValue(entry.Object, out EntityId civilization)) yield return (civilization, Part.Throne);
            else if (_world.Figures.Contains(entry.Subject)) yield return (_world.Figures[entry.Subject].CivilizationId, Part.Throne);
        }
        else if (entry.Kind == EventKind.FigureDied && _thrones.TryGetValue(entry.Subject, out EntityId throne))
        {
            yield return (throne, Part.Throne);
        }
        else if (entry.Kind == EventKind.CivilizationFell)
        {
            yield return (entry.Subject, Part.Death);
        }
    }

    private static bool IsOfTheThrone(EventKind kind) => kind is
        EventKind.RulerCrowned or EventKind.RulerTermEnded or EventKind.RulerDeposed or EventKind.RulerAbdicated or
        EventKind.RegencyBegan or EventKind.RegencyEnded or EventKind.SuccessionDisputed or EventKind.DynastyAscended;

    private int? Draw(HistoryEvent entry, int first, int last, DetMap<EntityId, int> struck)
    {
        if (first > last) return null;
        if (IsOfTheThrone(entry.Kind)) return Pick(entry, first, Math.Min(last, first + Vacant), _ => 1);

        LocalYear? place = YearOf(entry);
        bool even = place is null || place.Parts.Count == 1;
        int? In(params SeasonKind[] kinds) => Pick(entry, first, last, day => even || Array.IndexOf(kinds, place!.On(day)) >= 0 ? 1 : 0);

        switch (entry.Kind)
        {
            case EventKind.FigureBorn:
                return Pick(entry, first, last, _ => 1);

            case EventKind.FigureDied:
                switch (_world.Figures[entry.Subject].DeathCause)
                {
                    // The battle is dated and the death only by its year: they are of the same quarter.
                    case DeathCause.Battle:
                        return first == 0 ? 0 : null;
                    case DeathCause.Disaster:
                        return struck.TryGetValue(entry.Subject, out int day) ? day : null;
                    case DeathCause.Plague or DeathCause.WorldEnded:
                        return null;
                    case DeathCause.Childbirth:
                        return Pick(entry, first, Math.Min(last, first + Childbed), _ => 1);
                    case DeathCause.OldAge or DeathCause.Illness when !even:
                        return Pick(entry, first, last, day => place!.On(day) is SeasonKind.Winter or SeasonKind.Rains ? 2 : 1);
                    default:
                        return Pick(entry, first, last, _ => 1);
                }

            // Not while everybody is at the harvest.
            case EventKind.FigureMarried:
                return In(SeasonKind.Autumn, SeasonKind.Winter, SeasonKind.Spring, SeasonKind.Dry);

            case EventKind.JourneyMade or EventKind.JourneyWaylaid or EventKind.FigureMoved or EventKind.TradeRouteOpened
                or EventKind.SeamFound or EventKind.OreFoundAfar or EventKind.TownRaided or EventKind.RaidBeatenOff:
                return Pick(entry, first, last, day => even || place!.OpenDays(day, 1) > 0 ? 1 : 0);

            case EventKind.RoadBuilt or EventKind.RoadPaved or EventKind.SettlementFortified or EventKind.WorkRaised
                or EventKind.HolySiteFounded or EventKind.TownRebuilt or EventKind.WaterBrought:
                return In(SeasonKind.Spring, SeasonKind.Summer, SeasonKind.Thaw, SeasonKind.Dry);

            // Hunger comes when the stores are empty and the next harvest is still in the fields.
            case EventKind.SettlementFamine:
                return In(SeasonKind.Spring, SeasonKind.Thaw, SeasonKind.Rains);

            // The market is on the way to the summer pastures or back from them.
            case EventKind.HerdersAtMarket:
                return In(SeasonKind.Spring, SeasonKind.Autumn, SeasonKind.Thaw);

            case EventKind.HerdsPerished:
                return entry.DataValue(Narration.VoiceDataKey) == "winter" ? In(SeasonKind.Winter) : In(SeasonKind.Summer, SeasonKind.Dry);

            case EventKind.TownBurned:
                return In(SeasonKind.Winter, SeasonKind.Spring, SeasonKind.Summer, SeasonKind.Autumn, SeasonKind.Thaw, SeasonKind.Dry);

            case EventKind.DisasterStruck:
                return entry.DataValue("kind") switch
                {
                    "an earthquake" or "an eruption" => Pick(entry, first, last, _ => 1),
                    "a great flood" => In(SeasonKind.Spring, SeasonKind.Thaw, SeasonKind.Rains),
                    "a storm off the sea" => In(SeasonKind.Autumn, SeasonKind.Winter, SeasonKind.Rains),
                    "a killing winter" => In(SeasonKind.Winter),
                    _ => In(SeasonKind.Summer, SeasonKind.Dry),
                };

            default:
                return null;
        }
    }

    /// <summary>A day between two, as likely as its weight, from a stream that belongs to the event. Null when none has any.</summary>
    /// <remarks>
    /// The stream comes from what happened and not from the number of the event: an option that only adds lines to the record
    /// moves the numbers of the others, and must not move their days.
    /// </remarks>
    private int? Pick(HistoryEvent entry, int first, int last, Func<int, int> weight)
    {
        int total = 0;
        for (int day = first; day <= last; day++) total += weight(day);
        if (total == 0) return null;

        (EventKind, long, long, long) same = (entry.Kind, Number(entry.Subject), Number(entry.Object), Number(entry.Location));
        int before = _drawn.GetValueOrDefault(same);
        _drawn[same] = before + 1;
        int left = _world.Root.Fork("likely-day", Number(entry.Subject))
            .Fork("with", Number(entry.Object))
            .Fork("at", Number(entry.Location))
            .Fork("on", ((long)entry.Year << 32) | ((long)(int)entry.Kind << 8) | (uint)before)
            .NextInt(total);
        for (int day = first; day <= last; day++)
        {
            left -= weight(day);
            if (left < 0) return day;
        }

        return null;
    }

    /// <summary>The same number for nobody and nowhere in a world just made and in one read back from its file.</summary>
    private static long Number(EntityId id) => (id.IsNone ? EntityId.None : id).ToDiscriminator();

    /// <summary>The seasons of the place an event is about: its own, a town's, or where the person lived that year.</summary>
    private LocalYear? YearOf(HistoryEvent entry)
    {
        EntityId region = RegionOf(entry.Location, entry.Year);
        if (region.IsNone) region = RegionOf(entry.Subject, entry.Year);
        if (region.IsNone) region = RegionOf(entry.Object, entry.Year);
        if (region.IsNone) return null;
        if (_years.TryGetValue(region, out LocalYear? known)) return known;

        LocalYear year = LocalYear.Of(_world.Regions[region], _daysPerYear, _world.Config.WorldSize, _world.Config.Latitudes);
        _years[region] = year;
        return year;
    }

    private EntityId RegionOf(EntityId id, int year)
    {
        switch (id.Kind)
        {
            case EntityKind.Region when _world.Regions.Contains(id):
                return id;
            case EntityKind.Settlement when _world.Settlements.Contains(id):
                return _world.Settlements[id].RegionId;
            case EntityKind.Figure when _world.Figures.Contains(id):
                EntityId home = EntityId.None;
                foreach (Residence one in _world.Figures[id].Residences)
                {
                    if (one.FromYear <= year) home = one.SettlementId;
                }

                return home.IsNone ? EntityId.None : RegionOf(home, year);
            default:
                return EntityId.None;
        }
    }
}
