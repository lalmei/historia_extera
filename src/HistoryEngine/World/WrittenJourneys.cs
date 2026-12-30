using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>Writes a book of somebody's journeys as they, or somebody of their world, could have written it (#425).</summary>
/// <remarks>
/// <para><b>Whoever took the roads says "I".</b> They wrote it, or had it written from their own mouth. Anybody else
/// writes of them, from memory, books or talk, as for a life (<see cref="WrittenLives"/>).</para>
///
/// <para><b>A road taken ten times is one road.</b> A merchant's yearly trip is told once, with how often. What went
/// wrong on the way is told each time.</para>
/// </remarks>
internal static class WrittenJourneys
{
    /// <summary>A round trip shorter than this is not called long.</summary>
    private const int LongRoad = 10;

    /// <summary>One road, and every time it was taken for the same reason.</summary>
    private sealed record Road(EntityId From, EntityId To, JourneyKind Kind, int Order)
    {
        public List<Journey> Trips { get; } = new();

        public bool Troubled => Trips.Exists(trip => trip.Outcome != JourneyOutcome.Returned);
    }

    public static TomeContents Compose(
        WorldState world, Settlement town, Figure figure, IReadOnlyList<Journey> trips, int year, IRng rng, double learning, BookHands hands)
    {
        IRng account = rng.Fork("roads");
        List<Artifact> works = WrittenLives.WorksNaming(world, town, figure.Id, year);
        LifeBasis basis = WrittenLives.Basis(figure, year, hands, works);
        bool wrote = hands.Writer?.Id == figure.Id;
        bool dictated = !wrote && hands.Writer is not null && hands.Patron?.Id == figure.Id && figure.IsAlive;
        bool own = wrote || dictated;
        Pronouns p = own ? Pronouns.Own : Pronouns.Of(figure);
        var slips = new List<TomeSlip>();

        var text = new WrittenLives.Passage(figure.Id);
        text.Say(own
            ? "This is a book of the roads I, " + figure.FullName + ", took."
            : "This is a book of the roads " + figure.FullName + " took.");

        List<Road> roads = Told(trips, basis);
        foreach ((int Year, Road Road) one in roads
            .Select(road => (Year: YearTold(road), Road: road))
            .OrderBy(one => one.Year)
            .ThenBy(one => one.Road.Order))
        {
            Tell(one.Road, one.Year);
        }

        if (roads.Count == 0) text.Say(p.Subject + " kept a book of travels, though no journey had yet been entered.");

        Journey? longest = roads
            .SelectMany(road => road.Trips)
            .Where(trip => trip.Outcome == JourneyOutcome.Returned && trip.DurationDays >= LongRoad)
            .OrderByDescending(trip => trip.DurationDays)
            .FirstOrDefault();
        if (roads.Count > 1 && longest is not null && basis != LifeBasis.Hearsay)
        {
            text.Say(
                "The longest of these roads was the one to " + world.NameOf(longest.ToSettlementId) + ", "
                    + Number(longest.DurationDays) + " days there and back.",
                longest.ToSettlementId);
        }

        return new TomeContents(
            TomeContentKind.Itinerary,
            figure.Id,
            EntityId.None,
            new[] { text.Under("Itinerary"), HowKnown().Under("How this is known") },
            year)
        {
            Basis = basis,
            Slips = slips,
        };

        // A road taken often has a first and a last year, and those are not lost. A single trip can move.
        int YearTold(Road road)
        {
            Journey first = road.Trips[0];
            IRng memory = account.Fork("road", road.Order);
            if (road.Trips.Count > 1 || !WrittenLives.Errs(memory, basis, learning, year - first.Year)) return first.Year;

            int when = WrittenLives.Moved(
                memory, first.Year, basis, Math.Max(1, figure.BirthYear), Math.Min(year, figure.DeathYear ?? year));
            if (when != first.Year) slips.Add(new TomeSlip(TomeSlipKind.Year, WrittenLives.CauseOf(basis), road.To));
            return when;
        }

        void Tell(Road road, int when)
        {
            string way = " went from " + world.NameOf(road.From) + " to " + world.NameOf(road.To);
            string why = ", " + Purpose(road.Kind) + ".";
            string often = road.Trips.Count == 2 ? "twice" : Number(road.Trips.Count) + " times";
            int last = road.Trips[^1].Year;
            string sentence = road.Trips.Count == 1
                ? "In " + Number(when) + " " + p.He + way + why
                : last == when
                    ? "In " + Number(when) + " " + p.He + way + " " + often + why
                    : "Between " + Number(when) + " and " + Number(last) + " " + p.He + way + " " + often + why;
            text.Say(sentence, road.Trips.Select(trip => trip.ViaId).Prepend(road.To).Prepend(road.From));

            string place = world.NameOf(road.To);
            foreach (Journey trip in road.Trips)
            {
                string at = "In " + Number(road.Trips.Count == 1 ? when : trip.Year) + " " + p.He;
                switch (trip.Outcome)
                {
                    case JourneyOutcome.Waylaid:
                        string? cause = world.Chronicle.Events.FirstOrDefault(entry =>
                            entry.Kind == EventKind.JourneyWaylaid && entry.Subject == figure.Id && entry.Year == trip.Year)
                            ?.DataValue("cause");
                        text.Say(at + " came to grief on the way to " + place + (cause is null ? "." : ", " + cause + "."));
                        break;
                    case JourneyOutcome.Lost:
                        text.Say(at + " did not come back from the road to " + place + ".");
                        break;
                    case JourneyOutcome.Stayed:
                        text.Say(at + " made a home at " + place + ".");
                        break;
                }
            }
        }

        WrittenLives.Passage HowKnown()
        {
            if (!dictated) return WrittenLives.Closing(world, town, figure, year, hands, basis, works, "travels");

            Figure writer = hands.Writer!;
            var known = new WrittenLives.Passage(figure.Id, town.Id, writer.Id);
            known.Say(
                "These are the words of " + figure.FullName + ". " + writer.FullName + " wrote them down at " + town.Name + ".");
            return known;
        }
    }

    /// <summary>The roads this writer has to tell: every one, or those that people still speak of.</summary>
    private static List<Road> Told(IReadOnlyList<Journey> trips, LifeBasis basis)
    {
        var roads = new List<Road>();
        foreach (Journey trip in trips)
        {
            Road? road = roads.Find(one =>
                one.From == trip.FromSettlementId && one.To == trip.ToSettlementId && one.Kind == trip.Kind);
            if (road is null)
            {
                road = new Road(trip.FromSettlementId, trip.ToSettlementId, trip.Kind, roads.Count);
                roads.Add(road);
            }

            road.Trips.Add(trip);
        }

        int most = basis switch { LifeBasis.Witness => 12, LifeBasis.Record => 8, _ => 4 };
        return roads
            .OrderByDescending(road => road.Troubled)
            .ThenByDescending(road => road.Trips.Count)
            .ThenBy(road => road.Order)
            .Take(most)
            .ToList();
    }

    private static string Purpose(JourneyKind kind) => kind switch
    {
        JourneyKind.Trade => "on trade",
        JourneyKind.Pilgrimage => "on pilgrimage",
        JourneyKind.Mission => "on a clerical errand",
        JourneyKind.Wandering => "looking for work",
        JourneyKind.Campaign => "with the army",
        JourneyKind.Voyage => "at sea",
        JourneyKind.Works => "to work on a building",
        JourneyKind.Quest => "in search of something lost",
        _ => "as a guest",
    };

    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);
}
