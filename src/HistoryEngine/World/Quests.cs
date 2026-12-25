using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;

namespace HistoryEngine.World;

/// <summary>
/// People who spend years going after something that was left behind (#229).
/// </summary>
/// <remarks>
/// <para><b>A seeker knows only what their own tie proves.</b> A reader can see where a crown lies.
/// Its last owner's grandson knows that his family had it, and where. The rest has to be asked of
/// somebody else's grandchildren, read in a book that names it, or heard in a town that once kept it,
/// and each of those is a journey with an ordinary road under it.</para>
///
/// <para><b>What was learned is in the steps and nowhere else.</b> Every step names the place it points
/// on to, and how far a trail has gone is read back from the steps of everybody who followed it. So a
/// later seeker starts where the last one stopped, and a reader can check why.</para>
///
/// <para><b>One search ends it, either way.</b> Whoever has dug where the trail ends and found
/// nothing has no lead left. They have shown the next one where not to look, and that is worth
/// something: each search recorded at a place raises the chance of the one after.</para>
///
/// <para><b>Everything rolls on forks of the thing or the seeker, and the year.</b> Who else is on the
/// road cannot change what this one finds.</para>
/// </remarks>
internal static class Quests
{
    /// <summary>Years a seeker gives it.</summary>
    public const int YearsAllowed = 12;

    /// <summary>The age from which nobody sets out on years of roads.</summary>
    /// <remarks>
    /// The age at which a bad road is much likelier to kill. Without it the lowest id in a family is
    /// its oldest member, and more than a quarter of all searches ended in the seeker's bed.
    /// </remarks>
    private const int TooOld = 55;

    /// <summary>Yearly chance that somebody goes after a thing nobody is looking for.</summary>
    private const double CallChance = 0.005;

    /// <summary>Yearly chance that a seeker with a lead can leave home to follow it.</summary>
    private const double LegChance = 0.60;

    /// <summary>Chance that the first search of a place finds what lies there.</summary>
    private const double FirstSearch = 0.20;

    /// <summary>What each recorded search of the place adds for the next one.</summary>
    private const double EarlierSearch = 0.10;

    /// <summary>The most any search can hope for.</summary>
    private const double BestSearch = 0.50;

    private const string SomebodyElse = "somebody else had found it";

    /// <summary>The author of the people it came from wrote that it stays lost.</summary>
    private const string Forbidden = "it was to stay lost";

    /// <summary>One journey a seeker could make next.</summary>
    /// <param name="PlaceId">The place it concerns, which for a search is the old town.</param>
    /// <param name="DestinationId">Where the road goes: the town living on that spot, if one is.</param>
    /// <param name="SubjectId">The person to ask or the book to read, or none.</param>
    /// <param name="Reaches">How far along the thing's path it would take the trail.</param>
    public readonly record struct Lead(
        QuestLeg Leg, EntityId PlaceId, EntityId DestinationId, EntityId SubjectId, int Reaches);

    /// <summary>How somebody is tied to a person in the thing's past. The closest first.</summary>
    private enum Tie
    {
        Own = 0,
        Kin = 1,
        Bond = 2,
    }

    /// <summary>Somebody alive who can say where a thing was, and whose word that rests on.</summary>
    private readonly record struct Witness(Figure Person, EntityId From, int Rank, Tie Tie);

    /// <summary>A book that names the thing, in a town where it can be read.</summary>
    private readonly record struct Reading(Artifact Book, EntityId Town, int Rank);

    /// <summary>Everything anybody has learned about where one lost thing went.</summary>
    private sealed class Trail
    {
        public int Reached { get; set; } = -1;

        /// <summary>Whether anybody has asked or read, without which nobody may search.</summary>
        public bool Heard { get; set; }

        public int Searches { get; set; }

        /// <summary>The people already asked and the books already read.</summary>
        public List<EntityId> Sources { get; } = new();

        /// <summary>Whoever went after it last.</summary>
        public Figure? Last { get; set; }

        /// <summary>Whether somebody is after it now.</summary>
        public bool Followed { get; set; }
    }

    // -----------------------------------------------------------------------
    // Setting out
    // -----------------------------------------------------------------------

    /// <summary>Lets each thing that lies somewhere call somebody with a tie to it.</summary>
    public static void Begin(WorldState world, int year)
    {
        foreach (Artifact work in world.Artifacts)
        {
            if (work.IsExtant) continue;
            IRng rng = world.Root.Fork("quest-called", work.Id.ToDiscriminator()).Fork("year", year);
            if (!rng.Chance(CallChance)) continue;
            if (LostThings.Sought(world, work, year) is not { } thing) continue;

            Send(world, thing, year);
        }
    }

    /// <summary>Ends the search for a thing somebody else has come upon.</summary>
    internal static void Overtaken(WorldState world, Artifact work, int year)
    {
        foreach (Figure figure in world.Figures)
        {
            if (Undertakings.Current(figure) is { Kind: UndertakingKind.Quest } quest && quest.TargetId == work.Id)
            {
                Undertakings.Fail(world, figure, quest, year, SomebodyElse);
            }
        }
    }

    /// <summary>Sends somebody after a thing, unless somebody already is or nobody has cause to.</summary>
    internal static bool Send(WorldState world, LostThing thing, int year)
    {
        Trail trail = Follow(world, thing);
        return !trail.Followed && Call(world, thing, trail, year);
    }

    /// <summary>
    /// Sends the first person with a tie who is free, fit and has somewhere to begin.
    /// </summary>
    /// <remarks>
    /// Family before friends, and both before the faith or the scribe who has only read of it. Within
    /// each the lowest id, so nothing is rolled for who goes.
    /// </remarks>
    private static bool Call(WorldState world, LostThing thing, Trail trail, int year)
    {
        List<Reading> readings = Readings(world, thing);
        DetMap<EntityId, Witness> witnesses = Witnesses(world, thing, year);

        foreach (Tie tie in new[] { Tie.Kin, Tie.Bond })
        {
            foreach (KeyValuePair<EntityId, Witness> pair in witnesses)
            {
                Witness witness = pair.Value;
                if (witness.Tie != tie) continue;
                if (TrySend(
                    world,
                    thing,
                    trail,
                    witnesses,
                    readings,
                    witness.Person,
                    witness.From,
                    witness.Rank,
                    tie == Tie.Kin ? MemoryKind.Ambition : MemoryKind.Friendship,
                    tie == Tie.Kin ? "what the family knew of it" : "what a friend had told them",
                    year))
                {
                    return true;
                }
            }
        }

        foreach (Figure figure in world.Figures)
        {
            if (!figure.IsAlive) continue;
            if (thing.Work.Kind == ArtifactKind.Relic
                && figure.Occupation == Occupation.Clergy
                && !thing.Work.ReligionId.IsNone
                && figure.ReligionId == thing.Work.ReligionId)
            {
                if (TrySend(
                    world, thing, trail, witnesses, readings, figure, thing.Work.ReligionId, 0,
                    MemoryKind.Ambition, "what the faith remembered of it", year))
                {
                    return true;
                }
            }
            else if (thing.Work.Kind == ArtifactKind.Tome && figure.Occupation == Occupation.Scribe)
            {
                EntityId home = world.ResidenceOf(figure);
                foreach (Reading reading in readings)
                {
                    if (reading.Town != home) continue;
                    if (TrySend(
                        world, thing, trail, witnesses, readings, figure, reading.Book.Id, reading.Rank,
                        MemoryKind.Ambition, "what a book at home said of it", year))
                    {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    private static bool TrySend(
        WorldState world,
        LostThing thing,
        Trail trail,
        DetMap<EntityId, Witness> witnesses,
        List<Reading> readings,
        Figure seeker,
        EntityId from,
        int rank,
        MemoryKind motive,
        string known,
        int year)
    {
        if (!Free(world, seeker, year)) return false;

        // Whoever lives on the spot has no road to take. They may come on it by chance.
        EntityId home = world.ResidenceOf(seeker);
        if (LostThings.TownAt(world, thing.LiesAt)?.Id == home) return false;

        int own = Onward(world, thing, rank, home);
        int reached = Math.Max(own, trail.Reached);
        if (Leads(world, thing, trail, reached, witnesses, readings, seeker, home).Count == 0) return false;

        FigureUndertaking quest = Undertakings.Start(
            world,
            seeker,
            UndertakingKind.Quest,
            year,
            "the search for " + Named(thing.Work.Kind),
            thing.Work.Id,
            thing.Path[reached],
            EntityId.None,
            1,
            motive,
            from,
            thing.LossEvent,
            year + YearsAllowed);

        Undertakings.AddStep(
            world,
            quest,
            new UndertakingStep(year, thing.LossEvent, thing.Path[rank], from, known)
            {
                Leg = QuestLeg.Start,
                LeadId = thing.Path[own],
            });

        // Nothing carries over from somebody who was after another copy, on a path this one never took.
        if (trail.Last is { } before && trail.Reached >= 0)
        {
            Undertakings.AddStep(
                world,
                quest,
                new UndertakingStep(
                    year,
                    EventKind.UndertakingFailed,
                    thing.Path[trail.Reached],
                    before.Id,
                    "what an earlier seeker had learned")
                {
                    Leg = QuestLeg.Start,
                    LeadId = thing.Path[reached],
                });
        }

        return true;
    }

    /// <summary>Whether somebody could give years to this: neither young nor old, whole, at home and with no other goal.</summary>
    /// <remarks>A ruler or a regent sends people; they do not go.</remarks>
    private static bool Free(WorldState world, Figure figure, int year)
    {
        if (!figure.IsAlive || figure.AgeIn(year) < Succession.MajorityAge) return false;
        if (figure.AgeIn(year) >= TooOld || !Undertakings.CanStart(figure, year)) return false;
        if (LifeStories.Fitness(figure, year) <= 0.0 || figure.IsAwayAt(world.Now)) return false;
        if (world.ResidenceOf(figure).IsNone || Succession.HoldsAThrone(world, figure)) return false;
        return !world.Civilizations.Contains(figure.CivilizationId)
            || world.Civilizations[figure.CivilizationId].RegentId != figure.Id;
    }

    private static string Named(ArtifactKind kind) => kind switch
    {
        ArtifactKind.Regalia => "lost regalia",
        ArtifactKind.Weapon => "a lost weapon",
        ArtifactKind.Relic => "a lost relic",
        ArtifactKind.Tome => "a lost book",
        ArtifactKind.Idol => "a lost idol",
        ArtifactKind.Jewel => "a lost jewel",
        ArtifactKind.Clothing => "a lost garment",
        ArtifactKind.Armor => "lost armour",
        _ => "a lost treasure",
    };

    // -----------------------------------------------------------------------
    // The trail
    // -----------------------------------------------------------------------

    /// <summary>Reads back how far a thing has been followed since it was lost.</summary>
    private static Trail Follow(WorldState world, LostThing thing)
    {
        var trail = new Trail();
        int latest = int.MinValue;
        foreach (Figure figure in world.Figures)
        {
            foreach (FigureUndertaking quest in figure.Undertakings)
            {
                if (quest.Kind != UndertakingKind.Quest || quest.TargetId != thing.Work.Id) continue;
                if (quest.StartYear < thing.LostYear) continue;

                if (quest.State == UndertakingState.Active) trail.Followed = true;
                if (quest.StartYear > latest)
                {
                    latest = quest.StartYear;
                    trail.Last = figure;
                }

                foreach (UndertakingStep step in quest.Steps) Note(thing, trail, step);
            }
        }

        return trail;
    }

    private static void Note(LostThing thing, Trail trail, UndertakingStep step)
    {
        // Somebody turned back on the road has learned nothing.
        if (step.SourceKind == EventKind.JourneyWaylaid) return;

        if (step.Leg is QuestLeg.Ask or QuestLeg.Read)
        {
            trail.Heard = true;
            trail.Sources.Add(step.SubjectId);
        }

        if (step.Leg == QuestLeg.Search) trail.Searches++;
        trail.Reached = Math.Max(trail.Reached, thing.Rank(step.LeadId));
    }

    /// <summary>What a place on the path is worth to somebody who lives on one.</summary>
    /// <remarks>A town that once kept the thing knows where it went next, and so do its people.</remarks>
    private static int Onward(WorldState world, LostThing thing, int rank, EntityId home)
    {
        while (rank < thing.Path.Count - 1 && LostThings.TownAt(world, thing.Path[rank])?.Id == home) rank++;
        return rank;
    }

    /// <summary>
    /// Every journey that could tell this seeker something, or the search once nothing is left to learn.
    /// </summary>
    private static List<Lead> Leads(
        WorldState world,
        LostThing thing,
        Trail trail,
        int reached,
        DetMap<EntityId, Witness> witnesses,
        List<Reading> readings,
        Figure seeker,
        EntityId home)
    {
        var further = new List<Lead>();
        var same = new List<Lead>();
        int end = thing.Path.Count - 1;

        if (reached == end && trail.Heard)
        {
            EntityId spot = LostThings.TownAt(world, thing.LiesAt)?.Id ?? thing.LiesAt;
            if (spot != home) further.Add(new Lead(QuestLeg.Search, thing.LiesAt, spot, EntityId.None, end));
            return further;
        }

        foreach (KeyValuePair<EntityId, Witness> pair in witnesses)
        {
            Witness witness = pair.Value;
            if (witness.Person.Id == seeker.Id) continue;
            Hear(new Lead(
                QuestLeg.Ask,
                world.ResidenceOf(witness.Person),
                world.ResidenceOf(witness.Person),
                witness.Person.Id,
                witness.Rank));
        }

        foreach (Reading reading in readings)
        {
            Hear(new Lead(QuestLeg.Read, reading.Town, reading.Town, reading.Book.Id, reading.Rank));
        }

        if (trail.Heard && reached < end
            && LostThings.TownAt(world, thing.Path[reached]) is { } town && town.Id != home)
        {
            further.Add(new Lead(
                QuestLeg.Go, thing.Path[reached], town.Id, EntityId.None, reached + 1));
        }

        // Before anybody has been asked, even a story that takes the trail no further is worth
        // hearing: it says that what the family remembers is so.
        return further.Count > 0 || trail.Heard ? further : same;

        void Hear(Lead lead)
        {
            if (lead.DestinationId.IsNone || lead.DestinationId == home) return;
            if (trail.Sources.Contains(lead.SubjectId)) return;
            (lead.Reaches > reached ? further : same).Add(lead);
        }
    }

    /// <summary>The journey this seeker makes this year, if any. Ends the quest when no lead is left.</summary>
    public static Lead? Next(
        WorldState world, Figure seeker, FigureUndertaking quest, EntityId home, int year)
    {
        Artifact work = world.Artifacts[quest.TargetId];
        if (LostThings.Sought(world, work, year) is not { } thing)
        {
            bool stillLost = LostThings.Sought(work) is not null;
            Undertakings.Fail(world, seeker, quest, year, stillLost ? Forbidden : SomebodyElse);
            return null;
        }

        Trail trail = Follow(world, thing);
        List<Lead> leads = Leads(
            world,
            thing,
            trail,
            trail.Reached,
            Witnesses(world, thing, year),
            Readings(world, thing),
            seeker,
            home);
        if (leads.Count == 0)
        {
            Undertakings.Fail(world, seeker, quest, year, "the trail went cold");
            return null;
        }

        IRng turn = Turn(world, seeker, quest, year);
        return turn.Chance(LegChance) ? turn.Pick(leads) : null;
    }

    private static IRng Turn(WorldState world, Figure seeker, FigureUndertaking quest, int year) =>
        world.Root
            .Fork("undertaking", seeker.Id.ToDiscriminator())
            .Fork("goal", quest.Id)
            .Fork("year", year);

    /// <summary>Writes what a journey taught, and settles the quest when it was the search.</summary>
    public static void NoteJourney(
        WorldState world, Figure seeker, FigureUndertaking quest, Lead lead, Journey journey, int year)
    {
        LostThing thing = LostThings.Sought(world, world.Artifacts[quest.TargetId], year)
            ?? throw new InvalidOperationException("Nobody travels after a thing that is not lost.");

        if (journey.Outcome is JourneyOutcome.Waylaid or JourneyOutcome.Lost)
        {
            Undertakings.AddStep(
                world,
                quest,
                new UndertakingStep(
                    year, EventKind.JourneyWaylaid, lead.PlaceId, lead.SubjectId, journey.Outcome.ToString())
                {
                    Leg = lead.Leg,
                });
            if (journey.Outcome == JourneyOutcome.Waylaid) Remember(EventKind.JourneyWaylaid, 0.72);
            return;
        }

        bool found = lead.Leg == QuestLeg.Search
            && Turn(world, seeker, quest, year).Fork("search").Chance(SearchChance(Follow(world, thing).Searches));
        int reached = Onward(world, thing, lead.Reaches, world.ResidenceOf(seeker));

        Undertakings.AddStep(
            world,
            quest,
            new UndertakingStep(
                year,
                EventKind.JourneyMade,
                lead.PlaceId,
                lead.SubjectId,
                lead.Leg switch
                {
                    QuestLeg.Ask => "heard where it had been kept",
                    QuestLeg.Read => "read where it had been kept",
                    QuestLeg.Go => "learned there where it went next",
                    _ => found ? "found it" : "searched and found nothing",
                })
            {
                Leg = lead.Leg,
                LeadId = lead.Leg == QuestLeg.Search ? EntityId.None : thing.Path[reached],
            });
        quest.LastProgressYear = year;
        Remember(EventKind.JourneyMade, 0.52);

        if (lead.Leg != QuestLeg.Search)
        {
            quest.DestinationId = thing.Path[Math.Max(reached, thing.Rank(quest.DestinationId))];
            return;
        }

        if (!found)
        {
            Undertakings.Fail(world, seeker, quest, year, "nothing was found where the trail ended");
            return;
        }

        quest.Progress = quest.RequiredProgress;
        LostThings.BringHome(world, thing, seeker, year);

        // The line about the thing already says who brought it back and where to.
        Undertakings.Complete(world, seeker, quest, year, record: false);
        LifeStories.Remember(
            seeker, MemoryKind.Triumph, year, EventKind.ArtifactRecovered, thing.Work.Id, thing.LiesAt, 0.70);

        void Remember(EventKind source, double intensity) => LifeStories.Remember(
            seeker, MemoryKind.Journey, year, source, quest.TargetId, journey.ToSettlementId, intensity);
    }

    internal static double SearchChance(int earlier) =>
        Math.Min(BestSearch, FirstSearch + (EarlierSearch * earlier));

    // -----------------------------------------------------------------------
    // Who and what remembers
    // -----------------------------------------------------------------------

    /// <summary>
    /// Everybody alive and grown with a tie to somebody who owned it, made it or is its subject.
    /// </summary>
    /// <remarks>
    /// An owner says where they last kept it, the maker and the subject where it was made. Somebody
    /// tied to several of them is taken for the closest tie, and within it for the furthest place.
    /// Only bonds of goodwill count: nobody goes after an enemy's crown to honour him.
    /// </remarks>
    private static DetMap<EntityId, Witness> Witnesses(WorldState world, LostThing thing, int year)
    {
        var past = new DetMap<EntityId, int>();
        foreach (ArtifactHolding holding in thing.Work.Provenance) Know(holding.OwnerId, holding.SettlementId);
        Know(thing.Work.CreatorId, thing.Work.OriginSettlementId);
        if (thing.Work.TomeContents is { } contents) Know(contents.SubjectId, thing.Work.OriginSettlementId);

        var witnesses = new DetMap<EntityId, Witness>();
        foreach (KeyValuePair<EntityId, int> pair in past)
        {
            Figure principal = world.Figures[pair.Key];
            Hear(principal.Id, Tie.Own);

            var seen = new bool[world.Figures.Count];
            var line = new Stack<EntityId>(principal.ChildIds);
            while (line.Count > 0)
            {
                EntityId id = line.Pop();
                if (!world.Figures.Contains(id) || seen[id.Index]) continue;
                seen[id.Index] = true;
                Hear(id, Tie.Kin);
                foreach (EntityId child in world.Figures[id].ChildIds) line.Push(child);
            }

            foreach (EntityId spouse in principal.SpouseIds) Hear(spouse, Tie.Kin);
            foreach (FigureBond bond in principal.Bonds)
            {
                if (bond.Affection > 0.0) Hear(bond.OtherId, Tie.Bond);
            }

            void Hear(EntityId id, Tie tie)
            {
                if (!world.Figures.Contains(id)) return;
                Figure person = world.Figures[id];
                if (!person.IsAlive || person.AgeIn(year) < Succession.MajorityAge) return;
                if (witnesses.TryGetValue(id, out Witness known)
                    && (known.Tie < tie || (known.Tie == tie && known.Rank >= pair.Value)))
                {
                    return;
                }

                witnesses[id] = new Witness(person, principal.Id, pair.Value, tie);
            }
        }

        return witnesses;

        void Know(EntityId person, EntityId place)
        {
            if (!world.Figures.Contains(person)) return;
            int rank = Math.Max(0, thing.Rank(place));
            past[person] = Math.Max(rank, past.GetOrDefault(person, 0));
        }
    }

    /// <summary>Every book that names the thing, once for each town where somebody can read it.</summary>
    /// <remarks>
    /// A book knows what was so when the passage was written. A traveller's itinerary is left out: it
    /// names a thing the traveller went looking for, and says where they looked.
    /// </remarks>
    private static List<Reading> Readings(WorldState world, LostThing thing)
    {
        var readings = new List<Reading>();
        foreach (Artifact book in world.Artifacts)
        {
            if (book.Id == thing.Work.Id || book.TomeContents is not { } contents) continue;
            if (contents.Kind is TomeContentKind.Itinerary or TomeContentKind.RouteBook) continue;

            int written = int.MinValue;
            foreach (TomeSection section in contents.Sections)
            {
                if (section.References.Contains(thing.Work.Id)) written = Math.Max(written, section.Year);
            }

            if (written == int.MinValue) continue;

            int rank = 0;
            foreach (ArtifactHolding holding in thing.Work.Provenance)
            {
                if (holding.Year > written) break;
                rank = Math.Max(0, holding.SettlementId.IsNone ? rank : thing.Rank(holding.SettlementId));
            }

            if (book.IsExtant) readings.Add(new Reading(book, book.HolderId, rank));
            foreach (TomeCopy copy in contents.Copies)
            {
                if (copy.IsExtant) readings.Add(new Reading(book, copy.SettlementId, rank));
            }
        }

        return readings;
    }
}
