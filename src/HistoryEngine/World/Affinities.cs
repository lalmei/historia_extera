using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Systems;

namespace HistoryEngine.World;

/// <summary>
/// Friendships between two named people, from the contact that allowed one to how it ended.
/// </summary>
/// <remarks>
/// <para><b>The affiliative half of a social graph that only had the other one.</b> Every durable
/// tie the engine could write was either a fact of birth, a fact of office, or hostility:
/// <see cref="BondKind.Friend"/> was declared with the rest and had no write site anywhere, so the
/// only way two people could end up close was to be born related, appoint each other, or stand in
/// the same battle line. An ordinary peacetime life therefore had nothing in it, which is not a
/// sparse life honestly recorded — it is a category of experience the model could not represent.
/// </para>
///
/// <para><b>Contact is a precondition, not a roll.</b> Nothing here surveys a realm for two people
/// who might get on. A pair becomes eligible only by sharing a town in the year in question, and
/// what makes them likely is what the record already holds about them: a warm bond of office or
/// comradeship, a career in common, an experience in common, dispositions that are not opposed.
/// Sharing a realm is not contact — that is the mistake <see cref="Disputes"/> refused for
/// quarrels, and it produces a great deal of friendship that means nothing.</para>
///
/// <para><b>The ladder is what has been risked.</b> Known to each other, then a good turn done,
/// then a confidence given, then a tie both would name. No rung may be skipped and at most one is
/// walked per year, so a friendship in the export always shows the years it took to become one.
/// A friendship at the top rung is not closed: it stands, is reinforced for as long as the two
/// remain within reach of each other, and cools if they do not.</para>
///
/// <para><b>A betrayal needs something to betray.</b> It is reachable only from the two upper rungs
/// and only where the world has already written a reason — a grievance recorded against the friend,
/// an open quarrel between them, or a plot the betrayer is running against the friend's life. Where
/// there is no such pull nobody turns; there is no annual chance that a friend goes bad. This is
/// the one thing on the ladder a chronicle keeps, and it is what the rest of the ladder is for.</para>
///
/// <para>Deaths close friendships through <see cref="EndAtDeath"/>, called from
/// <see cref="Houses.Die"/> so the export can never show a standing friendship with a dead man in
/// it. Nothing here kills anybody: a betrayal leaves enmity, and what enmity becomes is already
/// answered by <see cref="Disputes"/> and <see cref="Conspiracies"/>.</para>
///
/// <para><b>Milestone 32 gives the ladder one rung further.</b> <see cref="AffinityStage.Lover"/>
/// was declared with the rest of <see cref="BondKind"/> and had no write site, exactly where
/// <see cref="BondKind.Friend"/> stood before this ladder existed — so a friendship eligible to
/// marry may now climb one rung past <see cref="AffinityStage.Friendship"/> instead of only
/// standing there. Marriage does not walk that rung; it reads it, in
/// <see cref="ResolveCourtshipAtMarriage"/>, called from the marriage roll rather than from this
/// file's own yearly pass — the ladder still only ever grows one rung a year, and a wedding is not
/// a year.</para>
///
/// <para><b>A courtship can still be betrayed, and needed no new path to allow it.</b>
/// <see cref="TurnsOnAFriend"/> already fires for any stage at or above
/// <see cref="AffinityStage.Confidence"/>, which a <see cref="AffinityStage.Lover"/> tie clears the
/// same way a <see cref="AffinityStage.Friendship"/> one does; it writes the same
/// <see cref="EventKind.FriendshipBetrayed"/> event and the same <see cref="BetrayalTie.Friendship"/>
/// record. This is deliberate rather than an oversight: a lover is still the friend they were before
/// they were a lover — the flag never left the bond — and a second betrayal path that existed only
/// for the rung above would duplicate a gate this file already has, for a distinction the reader
/// gets for free from the closed affinity's own <see cref="AffinityStage"/>.</para>
/// </remarks>
public static class Affinities
{
    /// <summary>Years without an act after which a friendship is treated as having cooled.</summary>
    private const int StaleYears = 12;

    /// <summary>
    /// How many friendships one person may be carrying at once.
    /// </summary>
    /// <remarks>
    /// Low, because the list is meant to be the people who matter rather than everyone a courtier
    /// was ever civil to. It is also the brake on the whole system: the pair loop below is over
    /// co-residents, so without a cap a capital would produce a complete graph of its court.
    /// </remarks>
    private const int OpenCapacity = 3;

    /// <summary>The floor a recorded grievance must clear before a friend might turn on the other.</summary>
    private const double BetrayalFloor = 0.30;

    /// <summary>Chance a co-resident pair with nothing else in common come to know each other.</summary>
    private const double ContactFloor = 0.006;

    private const double ContactFromWarmth = 0.055;

    // -----------------------------------------------------------------------
    // The yearly pass
    // -----------------------------------------------------------------------

    /// <summary>Carries every standing friendship one year further, and lets new ones begin.</summary>
    /// <remarks>
    /// Standing ones first. A pair whose friendship ended this year is then not also a pair that
    /// struck one up in the same year, and the capacity a cooling frees is available immediately
    /// rather than a year later — which is the behaviour a reader would assume from the dates.
    /// </remarks>
    public static void Tick(WorldState world, int year)
    {
        Advance(world, year);
        Marriages(world, year);
        Form(world, year);
    }

    private static void Advance(WorldState world, int year)
    {
        // Gathered before anything is advanced, for the reason the quarrel pass gathers: an ending
        // reaches LifeStories and from there into lists this loop would otherwise be standing in.
        var open = new List<FigureAffinity>();
        foreach (Figure figure in world.LivingFigures)
        {
            foreach (FigureAffinity affinity in figure.Affinities)
            {
                if (!affinity.IsOpen || affinity.OpenerId != figure.Id) continue;
                if (!world.Figures.Contains(affinity.FriendId)) continue;

                open.Add(affinity);
            }
        }

        foreach (FigureAffinity affinity in open)
        {
            if (!affinity.IsOpen) continue;

            Carry(
                world,
                world.Figures[affinity.OpenerId],
                world.Figures[affinity.FriendId],
                affinity,
                year);
        }
    }

    private static void Carry(
        WorldState world, Figure opener, Figure friend, FigureAffinity affinity, int year)
    {
        if (!opener.IsAlive || !friend.IsAlive)
        {
            Close(
                affinity,
                year,
                AffinityOutcome.Lapsed,
                EventKind.FigureDied,
                "death ended it");
            return;
        }

        if (!InReach(world, opener, friend))
        {
            End(
                world,
                affinity,
                opener,
                friend,
                year,
                AffinityOutcome.Parted,
                "a border came between them");
            return;
        }

        bool together = world.ResidenceOf(opener) == world.ResidenceOf(friend);

        if (TurnsOnAFriend(world, opener, friend, affinity, year)) return;

        if (year - affinity.LastActionYear >= StaleYears)
        {
            End(
                world,
                affinity,
                opener,
                friend,
                year,
                AffinityOutcome.Cooled,
                "it went cold with the years");
            return;
        }

        if (affinity.Stage == AffinityStage.Lover)
        {
            // Courtship's own top rung. Nothing here climbs it further — there is nowhere left to
            // climb to — and nothing here marries it either: that is a choice HouseholdSystem
            // makes at its own roll, reading this tie rather than being driven by it, the same
            // separation Turns keeps between what a bond permits and who acts on it. A standing
            // courtship is reinforced for as long as the two remain within reach, on the same
            // town-and-stale-clock terms a standing friendship already keeps.
            if (!together) return;

            affinity.LastActionYear = year;
            LifeStories.WarmCourtship(
                opener, friend, year, EventKind.AffinityDeepened, world.ResidenceOf(opener));
            return;
        }

        if (affinity.Stage == AffinityStage.Friendship)
        {
            // Living in the same town is what keeps the stale clock from reaching it; friends who
            // end up in different towns drift, which is the one thing residence history was always
            // able to say and nothing yet asked it.
            if (!together) return;

            if (CourtshipEligible(world, opener, friend, year))
            {
                double courtshipWarmth = Warmth(world, opener, friend, year);
                double courtshipClimb = DetMath.Clamp(
                    0.02 + (0.12 * courtshipWarmth), 0.01, 0.18);

                // Drawn even for a pair that then fails the roll, so a courtship's own stream does
                // not depend on how many other eligible pairs shared the same town this year — the
                // property Fork exists to give every question on this ladder.
                if (Fork(world, opener, friend, year, "court").Chance(courtshipClimb))
                {
                    Deepen(world, opener, friend, affinity, year);
                    return;
                }
            }

            affinity.LastActionYear = year;
            LifeStories.Warm(
                opener, friend, year, EventKind.AffinityDeepened, world.ResidenceOf(opener));
            return;
        }

        if (!together) return;

        double warmth = Warmth(world, opener, friend, year);
        double climb = DetMath.Clamp(0.06 + (0.34 * warmth), 0.02, 0.55);
        if (!Fork(world, opener, friend, year, "deepen").Chance(climb)) return;

        Deepen(world, opener, friend, affinity, year);
    }

    /// <summary>
    /// Whether a standing friendship is also one the ladder may carry into a courtship.
    /// </summary>
    /// <remarks>
    /// <para>The same four guards a marriage roll already enforces — age, an existing spouse, a
    /// vow of celibacy, close kin — read from <see cref="HouseholdSystem"/> rather than duplicated,
    /// so a rule that tightens there (a faith adding itself to <see cref="HouseholdSystem"/>'s
    /// celibate list, say) tightens here for free instead of drifting out of step.</para>
    ///
    /// <para>The one guard a friendship never needed: opposite sexes. This engine's marriage roll
    /// pairs a figure with the opposite sex and nothing downstream reads a same-sex spouse, so a
    /// same-sex pair climbing to <see cref="AffinityStage.Lover"/> would reach a rung nothing could
    /// ever consume — a courtship that can only ever cool or part, never marry, which is a poorer
    /// account of those two people's friendship than simply leaving it a friendship.</para>
    ///
    /// <para><b>Nor may either of them already be courting somebody else.</b> Marriage refuses a
    /// second spouse, but nothing about <see cref="AffinityStage"/> stops a figure holding several
    /// open friendships at once — <see cref="OpenCapacity"/> is three — and without this guard two
    /// of them could each climb to <see cref="AffinityStage.Lover"/> in different years. Refused
    /// here, at the climb, rather than caught later at the marriage roll or the read: the same
    /// choice <see cref="OpenCapacity"/> itself makes for a friendship's own count, and the one that
    /// lets <see cref="OpenLover"/> and <c>HouseholdSystem.MatchLover</c> both trust there is at
    /// most one to find.</para>
    /// </remarks>
    private static bool CourtshipEligible(WorldState world, Figure opener, Figure friend, int year)
    {
        if (opener.Sex == friend.Sex) return false;
        if (opener.IsMarried || friend.IsMarried) return false;
        if (opener.AgeIn(year) < HouseholdSystem.MarriageAge) return false;
        if (friend.AgeIn(year) < HouseholdSystem.MarriageAge) return false;
        if (HouseholdSystem.VowedToCelibacy(world, opener)) return false;
        if (HouseholdSystem.VowedToCelibacy(world, friend)) return false;
        if (Succession.AreCloseKin(world, opener, friend)) return false;
        if (OpenLover(opener) is not null || OpenLover(friend) is not null) return false;

        return true;
    }

    /// <summary>Walks one rung, and writes what was done to get there.</summary>
    private static void Deepen(
        WorldState world, Figure opener, Figure friend, FigureAffinity affinity, int year)
    {
        affinity.Stage++;
        affinity.LastActionYear = year;
        affinity.PlaceId = world.ResidenceOf(opener);

        // A favour has a giver and a receiver; the other two rungs are mutual and are recorded
        // against the person who sought the friendship in the first place. Standing decides who
        // gives, because a good turn is mostly the ability to do one.
        Figure actor = affinity.Stage == AffinityStage.Kindness
            ? Means(opener, year) >= Means(friend, year) ? opener : friend
            : opener;
        Figure other = actor.Id == opener.Id ? friend : opener;

        affinity.Acts.Add(new AffinityAct(
            year,
            EventKind.AffinityDeepened,
            affinity.Stage,
            actor.Id,
            StageDetail(affinity.Stage)));

        switch (affinity.Stage)
        {
            case AffinityStage.Kindness:
                LifeStories.AddFavour(
                    actor, other, year, EventKind.AffinityDeepened, affinity.PlaceId);
                break;
            case AffinityStage.Confidence:
                LifeStories.AddConfidence(
                    opener, friend, year, EventKind.AffinityDeepened, affinity.PlaceId);
                break;
            case AffinityStage.Lover:
                LifeStories.AddCourtship(
                    opener, friend, year, EventKind.AffinityDeepened, affinity.PlaceId);
                break;
            default:
                LifeStories.AddFriendship(
                    opener, friend, year, EventKind.AffinityDeepened, affinity.PlaceId);
                break;
        }

        world.Chronicle.Record(
            year,
            EventKind.AffinityDeepened,
            actor.Id,
            obj: other.Id,
            location: affinity.PlaceId,
            data: Chronicle.Data(
                ("act", ActPhrase(world, affinity, actor, year))),
            significance: Significance.Routine);
    }

    /// <summary>
    /// The words for one step of a friendship, from the stage it reached, how it began and who
    /// did it.
    /// </summary>
    /// <remarks>
    /// <para>A bare transitive phrase, like <see cref="StageVerb"/>, because the templates supply
    /// both parties around it — and so never a possessive, which would have to agree with a
    /// subject the phrase cannot see. Four verbs carried nearly three thousand lines in a 400-year
    /// world, so a reader met "confided in" on every other page; the stage still decides the kind
    /// of act, and the circumstances decide which one. A good turn from someone holding office is
    /// the kind only office can do. Two who met in the line of battle become comrades rather than
    /// neighbours.</para>
    /// <para>Its own stream, keyed on the pair and the stage, so the choice of words draws nothing
    /// from a stream any decision is made on.</para>
    /// </remarks>
    private static string ActPhrase(WorldState world, FigureAffinity affinity, Figure actor, int year)
    {
        IRng words = world.Root
            .Fork("affinity-words", affinity.OpenerId.ToDiscriminator())
            .Fork("with", affinity.FriendId.ToDiscriminator())
            .Fork("stage", (int)affinity.Stage);

        bool placed = actor.Offices.Exists(office => office.ToYear is null);
        string[] choices = affinity.Stage switch
        {
            AffinityStage.Kindness when placed => new[]
            {
                "spoke up for", "stood surety for", "found a place for", "put in a word for",
            },
            AffinityStage.Kindness when affinity.Origin == AffinityOrigin.SharedCampaign => new[]
            {
                "carried to safety", "shared rations with", "stood by", "stepped in to help",
            },
            AffinityStage.Kindness => new[]
            {
                "stepped in to help", "lent money to", "took in", "nursed", "did a good turn for",
            },
            AffinityStage.Confidence when affinity.Origin == AffinityOrigin.SharedService => new[]
            {
                "confided in", "came to rely on", "took counsel with",
            },
            AffinityStage.Confidence => new[]
            {
                "confided in", "came to trust", "shared a secret with", "sought the counsel of",
            },
            AffinityStage.Friendship when affinity.Origin == AffinityOrigin.SharedCampaign => new[]
            {
                "became comrades-in-arms with", "swore friendship with", "befriended",
            },
            AffinityStage.Friendship => new[]
            {
                "befriended", "became fast friends with", "grew close to", "swore friendship with",
            },
            AffinityStage.Lover => new[]
            {
                "fell in love with", "was smitten with", "fell for",
            },
            _ => new[] { StageVerb(affinity.Stage) },
        };

        return choices[words.NextInt(choices.Length)];
    }

    // -----------------------------------------------------------------------
    // Beginning
    // -----------------------------------------------------------------------

    /// <summary>
    /// Lets people who shared a town this year come to know each other.
    /// </summary>
    /// <remarks>
    /// <para>Bucketed by resolved residence in one pass, then evaluated pair by pair. Each pair's
    /// chance is forked from the two people and the year rather than drawn from a stream the loop
    /// shares, so whether two people meet does not depend on who else was in the room — the
    /// property the quarrel model gets for free by never surveying, and the closest this one can
    /// come to it while still asking a question about proximity.</para>
    ///
    /// <para>The capacity check is the exception and is deliberately live: whether a person has room
    /// for another friend genuinely depends on the friendships they already have, and one of those
    /// may have been made earlier in this same pass. It is the one place here where iteration order
    /// can decide something, and it decides which of two possible friendships happened rather than
    /// whether either could.</para>
    /// </remarks>
    private static void Form(WorldState world, int year)
    {
        var buckets = new DetMap<EntityId, List<Figure>>();

        foreach (Figure figure in world.LivingFigures)
        {
            if (!Eligible(world, figure, year)) continue;

            EntityId home = world.ResidenceOf(figure);
            if (home.IsNone) continue;

            if (!buckets.TryGetValue(home, out List<Figure>? residents) || residents is null)
            {
                residents = new List<Figure>();
                buckets[home] = residents;
            }

            residents.Add(figure);
        }

        foreach ((EntityId home, List<Figure> residents) in buckets)
        {
            for (int i = 0; i < residents.Count; i++)
            {
                for (int j = i + 1; j < residents.Count; j++)
                {
                    Consider(world, residents[i], residents[j], home, year);
                }
            }
        }
    }

    private static void Consider(
        WorldState world, Figure first, Figure second, EntityId home, int year)
    {
        if (!Available(first) || !Available(second)) return;
        if (Known(first, second)) return;

        FigureBond? bond = LifeStories.BondTo(first, second.Id);
        if (bond is not null)
        {
            // Close family is already the closest tie the engine records, and a quarrel is the
            // wrong place to start a friendship from — an enmity that warms is a reconciliation,
            // which the quarrel model already owns and answers on its own terms.
            BondKind barred = BondKind.Kin | BondKind.Spouse | BondKind.Rival | BondKind.Enemy;
            if ((bond.Kinds & barred) != BondKind.None) return;
        }

        double warmth = Warmth(world, first, second, year);
        double chance = DetMath.Clamp(
            ContactFloor + (ContactFromWarmth * warmth), 0.0, 0.20);
        if (!Fork(world, first, second, year, "meet").Chance(chance)) return;

        AffinityOrigin origin = Origin(bond);
        var affinity = new FigureAffinity(
            OpenedBy(first),
            first.Id,
            second.Id,
            year,
            origin,
            SourceOf(origin),
            second.Id,
            home);

        affinity.Acts.Add(new AffinityAct(
            year,
            EventKind.AcquaintanceFormed,
            AffinityStage.Acquaintance,
            first.Id,
            OriginDetail(origin)));

        first.Affinities.Add(affinity);
        second.Affinities.Add(affinity);

        LifeStories.AddAcquaintance(first, second, year, EventKind.AcquaintanceFormed, home);
        // The first act above keeps when and why they met on both life pages. Like
        // End below, keep a tie that never rose above acquaintance out of the chronicle.
        // Kindness and later rungs still write their events in the year they happen.
    }

    // -----------------------------------------------------------------------
    // Turning
    // -----------------------------------------------------------------------

    /// <summary>
    /// Offers one friend the chance to turn on the other, where the world gave them a reason to.
    /// </summary>
    /// <remarks>
    /// Both sides are asked, in id order, and at most one turns. The gate is the whole design: a
    /// friend with no recorded grievance, no open quarrel and no plot against the other's life
    /// cannot betray them at any odds, so a betrayal in the export is always answerable with the
    /// year and the entity that produced it.
    /// </remarks>
    /// <summary>What the world had already written that let one person turn on another.</summary>
    private readonly record struct Turning(double Pull, bool Quarrelling, bool Plotting);

    /// <summary>
    /// Whether this person turns on that one, and on what.
    /// </summary>
    /// <remarks>
    /// <para>The gate, shared by both kinds of tie so there is one answer to "could they" rather
    /// than two that drift apart — the same reason a duel and a battle share one wound model. A
    /// grievance the record already holds, an open quarrel between them, or a plot against the
    /// other's life; where there is none of the three nobody turns at any odds.</para>
    ///
    /// <para>What the tie is worth is what holds them back, and it is read from the bond rather
    /// than from the kind of tie: a marriage carried on obligation survives a grievance that one
    /// carried on nothing would not, and so does a friendship. That is why the same arithmetic can
    /// serve both without a spouse being given a discount for being a spouse.</para>
    /// </remarks>
    private static bool Turns(
        WorldState world,
        Figure betrayer,
        Figure betrayed,
        int year,
        string question,
        out Turning turning)
    {
        turning = default;

        FigureBond? bond = LifeStories.BondTo(betrayer, betrayed.Id);
        double grievance = bond?.Grievance ?? 0.0;
        bool quarrelling = betrayer.Disputes.Exists(
            dispute => dispute.IsOpen && dispute.Involves(betrayed.Id));
        bool plotting = betrayer.Plots.Exists(
            plot => plot.IsOpen && plot.TargetId == betrayed.Id);

        if (grievance < BetrayalFloor && !quarrelling && !plotting) return false;

        double pull = (grievance * 0.42)
            + (quarrelling ? 0.20 : 0.0)
            + (plotting ? 0.34 : 0.0)
            + (betrayer.Disposition.Values.Aggression * 0.14);

        double hold = bond is null
            ? 0.0
            : (bond.Obligation * 0.40)
                + (Math.Max(0.0, bond.Affection) * 0.30)
                + (Math.Max(0.0, bond.Trust) * 0.20);

        double chance = DetMath.Clamp(
            (0.08 + (0.46 * DetMath.Clamp01(pull))) * (1.0 - DetMath.Clamp01(hold)),
            0.01,
            0.50);
        if (!Fork(world, betrayer, betrayed, year, question).Chance(chance)) return false;

        turning = new Turning(DetMath.Clamp01(pull), quarrelling, plotting);
        return true;
    }

    /// <summary>Whether either friend turns on the other. Both are asked; at most one turns.</summary>
    private static bool TurnsOnAFriend(
        WorldState world, Figure opener, Figure friend, FigureAffinity affinity, int year)
    {
        if (affinity.Stage < AffinityStage.Confidence) return false;

        return Turn(world, opener, friend, affinity, year)
            || Turn(world, friend, opener, affinity, year);
    }

    private static bool Turn(
        WorldState world, Figure betrayer, Figure betrayed, FigureAffinity affinity, int year)
    {
        if (!Turns(world, betrayer, betrayed, year, "turn", out Turning turning)) return false;

        EntityId place = world.ResidenceOf(betrayed);
        affinity.BetrayerId = betrayer.Id;
        affinity.PlaceId = place;
        Close(
            affinity,
            year,
            AffinityOutcome.Betrayed,
            EventKind.FriendshipBetrayed,
            "one of them turned on the other",
            act: "turned on them",
            actor: betrayer.Id);

        LifeStories.Betray(
            betrayer,
            betrayed,
            year,
            EventKind.FriendshipBetrayed,
            place,
            DetMath.Clamp01(0.45 + (0.55 * turning.Pull)));

        Record(
            betrayer,
            betrayed,
            year,
            BetrayalTie.Friendship,
            turning,
            EventKind.FriendshipBetrayed,
            place);

        world.Chronicle.Record(
            year,
            EventKind.FriendshipBetrayed,
            betrayer.Id,
            obj: betrayed.Id,
            location: place,
            data: Chronicle.Data(
                ("cause", TurnDetail(turning.Quarrelling, turning.Plotting))));

        return true;
    }

    // -----------------------------------------------------------------------
    // Marriages
    // -----------------------------------------------------------------------

    /// <summary>
    /// Lets a marriage be turned on, by the same gate a friendship is.
    /// </summary>
    /// <remarks>
    /// <para><b>A marriage is the other tie somebody can be inside.</b> A spouse holds the most
    /// trust and the most access of anyone in the model — <see cref="Conspiracies"/> has always
    /// counted <see cref="BondKind.Spouse"/> among the privileged ways to reach a target — and
    /// until now a consort could join a plot against their crowned husband and the marriage
    /// recorded nothing about it. That is the betrayal the chronicle most wants and the one it
    /// could not write.</para>
    ///
    /// <para><b>It shares the gate rather than copying it.</b> One question, asked of a bond: is
    /// there a wrong the record already holds, and is what the tie is worth enough to hold this
    /// person back. A spouse is not given a discount for being a spouse; what makes a marriage
    /// harder to betray than a friendship is that its bond carries more obligation, which is a
    /// fact about the bond and reads the same either way.</para>
    ///
    /// <para><b>It does not end the marriage.</b> There is no divorce in this engine and this is
    /// not one by another name — the two remain married, and what changes is that one of them now
    /// holds an enmity and the other a betrayal they will carry. <see cref="BondKind.Betrayer"/> is
    /// what stops it happening twice: a marriage has no record of its own to close, and the
    /// <see cref="FigureBetrayal"/> written below is the episode rather than the state, so nothing
    /// reads it back to decide anything.</para>
    /// </remarks>
    private static void Marriages(WorldState world, int year)
    {
        foreach (Figure figure in world.LivingFigures)
        {
            if (!figure.IsAlive || !figure.IsMarried) continue;
            if (!world.Figures.Contains(figure.SpouseId)) continue;

            Figure spouse = world.Figures[figure.SpouseId];
            if (!spouse.IsAlive) continue;

            // Once per couple. Both sides are asked below, so entering from the lower id is a
            // guard against asking twice rather than a decision about who turns.
            if (figure.Id.CompareTo(spouse.Id) > 0) continue;
            if (Turned(figure, spouse) || Turned(spouse, figure)) continue;

            if (TurnOnASpouse(world, figure, spouse, year)) continue;

            TurnOnASpouse(world, spouse, figure, year);
        }
    }

    private static bool TurnOnASpouse(
        WorldState world, Figure betrayer, Figure betrayed, int year)
    {
        if (!Turns(world, betrayer, betrayed, year, "turn-spouse", out Turning turning))
        {
            return false;
        }

        EntityId place = world.ResidenceOf(betrayed);

        LifeStories.Betray(
            betrayer,
            betrayed,
            year,
            EventKind.SpouseBetrayed,
            place,
            DetMath.Clamp01(0.55 + (0.45 * turning.Pull)));

        Record(
            betrayer,
            betrayed,
            year,
            BetrayalTie.Marriage,
            turning,
            EventKind.SpouseBetrayed,
            place);

        world.Chronicle.Record(
            year,
            EventKind.SpouseBetrayed,
            betrayer.Id,
            obj: betrayed.Id,
            location: place,
            data: Chronicle.Data(
                ("cause", TurnDetail(turning.Quarrelling, turning.Plotting)),
                ("tie", betrayed.Sex == Sex.Female ? "wife" : "husband")));

        return true;
    }

    /// <summary>
    /// Writes the episode both parties keep, from whichever tie it was.
    /// </summary>
    /// <remarks>
    /// Both paths come here rather than only the marital one, though a betrayed friendship also has
    /// its closed <see cref="FigureAffinity"/>: the point of the record is that "who turned on whom"
    /// is one list, and a list that held only the marriages would answer the question wrongly for
    /// every friendship in the world. It duplicates nothing a consumer has to reconcile — the
    /// friendship says how the tie ended, and this says what the ending was.
    /// </remarks>
    private static void Record(
        Figure betrayer,
        Figure betrayed,
        int year,
        BetrayalTie tie,
        Turning turning,
        EventKind source,
        EntityId place)
    {
        var betrayal = new FigureBetrayal(
            TurnedBy(betrayer),
            betrayer.Id,
            betrayed.Id,
            year,
            tie,
            Cause(turning),
            source,
            place);

        betrayer.Betrayals.Add(betrayal);
        betrayed.Betrayals.Add(betrayal);
    }

    /// <summary>The recorded wrong the turn came from, in the order the gate weighs them.</summary>
    /// <remarks>
    /// A design on somebody's life outranks a quarrel with them, and a quarrel outranks a grievance
    /// nobody has acted on, which is the same order <see cref="TurnDetail"/> prints and the same
    /// order the pull is built in. Where more than one was true this names the gravest, because
    /// that is the one a reader is owed.
    /// </remarks>
    private static BetrayalCause Cause(Turning turning) =>
        turning.Plotting
            ? BetrayalCause.Design
            : turning.Quarrelling
                ? BetrayalCause.Quarrel
                : BetrayalCause.Grievance;

    /// <summary>How many times this person has already turned, which is the next id.</summary>
    private static int TurnedBy(Figure figure)
    {
        int turned = 0;
        foreach (FigureBetrayal betrayal in figure.Betrayals)
        {
            if (betrayal.BetrayerId == figure.Id) turned++;
        }

        return turned;
    }

    /// <summary>Whether this person has already been turned on by that one.</summary>
    private static bool Turned(Figure wronged, Figure other) =>
        LifeStories.BondTo(wronged, other.Id)?.Kinds.HasFlag(BondKind.Betrayer) == true;

    // -----------------------------------------------------------------------
    // Endings
    // -----------------------------------------------------------------------

    /// <summary>
    /// Closes every friendship a person's death leaves without a second party.
    /// </summary>
    /// <remarks>
    /// Called from the death itself rather than left to next year's pass, so that no export can
    /// show a standing friendship with a dead man in it — including the case that would otherwise
    /// always be caught, a death in the final year of a run.
    /// </remarks>
    public static void EndAtDeath(WorldState world, Figure figure, int year)
    {
        foreach (FigureAffinity affinity in figure.Affinities)
        {
            if (!affinity.IsOpen) continue;

            Close(
                affinity,
                year,
                AffinityOutcome.Lapsed,
                EventKind.FigureDied,
                "death ended it");
        }
    }

    /// <summary>An ending the two of them were both alive for, which is the only kind worth a line.</summary>
    private static void End(
        WorldState world,
        FigureAffinity affinity,
        Figure opener,
        Figure friend,
        int year,
        AffinityOutcome outcome,
        string how)
    {
        Close(affinity, year, outcome, EventKind.AffinityEnded, how);

        // Only friendships that got as far as being one are worth telling anybody about. An
        // acquaintance that came to nothing coming to nothing is not an event, and the timeline
        // would carry a great many of them.
        if (affinity.Stage < AffinityStage.Friendship) return;

        var data = Chronicle.Data(("manner", how));
        if (affinity.Stage == AffinityStage.Lover) data[Narration.VoiceDataKey] = "courtship";

        world.Chronicle.Record(
            year,
            EventKind.AffinityEnded,
            opener.Id,
            obj: friend.Id,
            location: affinity.PlaceId,
            data: data,
            significance: Significance.Routine);
    }

    /// <summary>Writes the ending into the shared record both parties read.</summary>
    /// <remarks>
    /// The act and the resolution are the same fact in two grammars, as they are for a quarrel: one
    /// completes a list of things that were done, the other completes "ended when".
    /// </remarks>
    private static void Close(
        FigureAffinity affinity,
        int year,
        AffinityOutcome outcome,
        EventKind actKind,
        string how,
        string? act = null,
        EntityId actor = default)
    {
        affinity.Outcome = outcome;
        affinity.Resolution = how;
        affinity.EndYear = year;
        affinity.LastActionYear = year;
        affinity.Acts.Add(new AffinityAct(
            year,
            actKind,
            affinity.Stage,
            actor.IsNone ? affinity.OpenerId : actor,
            act ?? how));
    }

    // -----------------------------------------------------------------------
    // Marriage reading the ladder
    // -----------------------------------------------------------------------

    /// <summary>
    /// Consumes a courtship a marriage matches, or ends one it overtakes instead.
    /// </summary>
    /// <remarks>
    /// <para>Called from <c>HouseholdSystem.Wed</c> once a marriage is decided, which is what lets
    /// the household roll read a courtship without owning the ladder that produced it — the same
    /// separation <see cref="CourtshipEligible"/> keeps by reading <see cref="HouseholdSystem"/>'s
    /// guards rather than the other way around. This is the one door out of
    /// <see cref="AffinityStage.Lover"/> besides cooling or a border: it is not walked, it is
    /// chosen, on a wedding day rather than an annual pass.</para>
    ///
    /// <para>Where the marriage is to the figure's own lover, that tie closes as
    /// <see cref="AffinityOutcome.Wed"/> — the good ending the rung was climbed for, and the reason
    /// <c>HouseholdSystem</c> weights toward it before ever reaching the political draw. Where
    /// either party carried a standing lover who is not the one at the altar, that tie closes as
    /// <see cref="AffinityOutcome.Overridden"/> and both halves of it keep a memory of what the
    /// marriage cost them — a fact both pages hold, the way a betrayal is. A figure with no open
    /// courtship at all costs this nothing beyond two short scans of a list capped at three.</para>
    /// </remarks>
    public static void ResolveCourtshipAtMarriage(WorldState world, Figure first, Figure second, int year)
    {
        FigureAffinity? firstLover = OpenLover(first);
        if (firstLover is not null && firstLover.Involves(second.Id))
        {
            CloseAsMarriage(world, firstLover, year);
            return;
        }

        if (firstLover is not null) Overtake(world, first, firstLover, year);

        FigureAffinity? secondLover = OpenLover(second);
        if (secondLover is not null) Overtake(world, second, secondLover, year);
    }

    /// <summary>This figure's own standing courtship, if any. At most one, by construction.</summary>
    /// <remarks>
    /// Nobody can carry two: <see cref="CourtshipEligible"/> refuses the climb to <em>anybody who
    /// already has one open</em>, checked directly against both parties' own affinity lists rather
    /// than inferred from something else being true of them. A figure may still hold up to
    /// <see cref="OpenCapacity"/> open friendships at once, and any of those could climb — but the
    /// first one that does closes this door on the other two, the same year it opens it for itself.
    /// </remarks>
    private static FigureAffinity? OpenLover(Figure figure)
    {
        foreach (FigureAffinity affinity in figure.Affinities)
        {
            if (affinity.IsOpen && affinity.Stage == AffinityStage.Lover) return affinity;
        }

        return null;
    }

    /// <summary>
    /// Whether this figure's own standing courtship, if any, is with exactly this candidate.
    /// </summary>
    /// <remarks>
    /// Read by <c>HouseholdSystem.Marry</c> after the partner is finally chosen, not before — a
    /// figure weighted toward their own lover may still end up married to somebody else if that
    /// roll fails, and the political draw that then runs may independently land on that same lover
    /// regardless. Asking the question this way, once, against whoever the marriage actually joined,
    /// is what keeps the courtship voice <c>HouseholdSystem.Wed</c> writes and the
    /// <see cref="AffinityOutcome.Wed"/> outcome this file writes in agreement: both read the same
    /// fact instead of two different guesses at it.
    /// </remarks>
    public static bool IsOpenLoverOf(Figure figure, Figure candidate)
    {
        FigureAffinity? lover = OpenLover(figure);
        return lover is not null && lover.Other(figure.Id) == candidate.Id;
    }

    /// <summary>
    /// Who this figure's own standing courtship is with, if they have one.
    /// </summary>
    /// <remarks>
    /// <see cref="IsOpenLoverOf"/> answers "is it this one" against a candidate already in hand;
    /// <c>HouseholdSystem.WedCourtships</c> has no candidate yet and needs to ask "who, if
    /// anyone" instead — the one other question <see cref="OpenLover"/> can answer without a
    /// second scan of a list this file already owns.
    /// </remarks>
    public static EntityId? OpenLoverId(Figure figure)
    {
        FigureAffinity? lover = OpenLover(figure);
        return lover?.Other(figure.Id);
    }

    private static void CloseAsMarriage(WorldState world, FigureAffinity affinity, int year)
    {
        Figure opener = world.Figures[affinity.OpenerId];
        Figure friend = world.Figures[affinity.FriendId];

        Close(affinity, year, AffinityOutcome.Wed, EventKind.AffinityEnded, "it became their marriage");

        world.Chronicle.Record(
            year,
            EventKind.AffinityEnded,
            opener.Id,
            obj: friend.Id,
            location: affinity.PlaceId,
            data: Chronicle.Data(
                ("manner", "it became their marriage"),
                (Narration.VoiceDataKey, "courtship")),
            significance: Significance.Routine);
    }

    private static void Overtake(WorldState world, Figure figure, FigureAffinity affinity, int year)
    {
        EntityId otherId = affinity.Other(figure.Id);

        Close(
            affinity,
            year,
            AffinityOutcome.Overridden,
            EventKind.AffinityEnded,
            "a marriage elsewhere overtook it");

        // Guarded the way Advance's own walk is: an open affinity's other party is expected to
        // still be on the books, but reading it back rather than trusting it is the cheaper habit
        // to keep uniformly than to reason anew about every call site that touches one.
        if (!world.Figures.Contains(otherId)) return;

        Figure other = world.Figures[otherId];
        LifeStories.Heartbreak(figure, other, year, EventKind.AffinityEnded, affinity.PlaceId);
        LifeStories.Heartbreak(other, figure, year, EventKind.AffinityEnded, affinity.PlaceId);

        world.Chronicle.Record(
            year,
            EventKind.AffinityEnded,
            figure.Id,
            obj: other.Id,
            location: affinity.PlaceId,
            data: Chronicle.Data(
                ("manner", "a marriage elsewhere overtook it"),
                (Narration.VoiceDataKey, "courtship")),
            significance: Significance.Routine);
    }

    // -----------------------------------------------------------------------
    // Reading the world
    // -----------------------------------------------------------------------

    /// <summary>
    /// How likely these two are to get on, from what the record already holds about them.
    /// </summary>
    /// <remarks>
    /// Every term is something the world wrote down: a bond of office or comradeship, a career in
    /// common, an experience in common, a distance in age, a distance in rank. None of it is a
    /// compatibility score rolled for the pair, because a rolled one would be indistinguishable
    /// from the disconnected flavour this whole model exists instead of.
    /// </remarks>
    private static double Warmth(WorldState world, Figure first, Figure second, int year)
    {
        double warmth = 0.10;

        FigureBond? bond = LifeStories.BondTo(first, second.Id);
        if (bond is not null)
        {
            BondKind warm = BondKind.Companion
                | BondKind.Patron
                | BondKind.Client
                | BondKind.Mentor
                | BondKind.Apprentice
                | BondKind.Guardian
                | BondKind.Ward;
            if ((bond.Kinds & warm) != BondKind.None) warmth += 0.22;

            warmth += Math.Max(0.0, bond.Affection) * 0.24;
            warmth += Math.Max(0.0, bond.Trust) * 0.18;
            warmth -= bond.Grievance * 0.40;
            warmth -= bond.Fear * 0.20;
        }

        if (first.Occupation == second.Occupation) warmth += 0.10;
        if (Shared(first, second)) warmth += 0.14;

        // Dispositions that are not opposed, on the axes a friendship would actually turn on. Not
        // similarity for its own sake: two people with the same appetite for war and the same
        // regard for custom have something to talk about, and the record says what both were.
        double apart =
            (Math.Abs(first.Disposition.Values.Aggression - second.Disposition.Values.Aggression)
                + Math.Abs(first.Disposition.Values.Piety - second.Disposition.Values.Piety)
                + Math.Abs(first.Disposition.Values.Tradition - second.Disposition.Values.Tradition))
            / 3.0;
        warmth += (1.0 - apart) * 0.16;

        int gap = Math.Abs(first.AgeIn(year) - second.AgeIn(year));
        if (gap > 20) warmth -= 0.10;
        if (gap > 40) warmth -= 0.10;

        // Rank. A crowned head and a resident of the same town are not two people who fall in
        // together, and letting them would make rulers everybody's friend — they are the figures
        // the chronicle records most and would therefore dominate every list.
        warmth -= Gulf(world, first, second) * 0.34;

        return DetMath.Clamp01(warmth);
    }

    /// <summary>Whether the two of them carry a memory of the same thing.</summary>
    /// <remarks>
    /// Cheap and exact: the memory lists are at most twelve long and every entry names the person,
    /// place, battle or route it is about, so two people who were in the same siege or lived
    /// through the same famine have an entry in common and the model can say so.
    /// </remarks>
    private static bool Shared(Figure first, Figure second)
    {
        foreach (SalientMemory mine in first.Memories)
        {
            if (mine.AboutId.IsNone) continue;
            if (mine.AboutId == second.Id) continue;

            foreach (SalientMemory theirs in second.Memories)
            {
                if (theirs.AboutId == mine.AboutId && theirs.Kind == mine.Kind) return true;
            }
        }

        return false;
    }

    /// <summary>How far apart in standing the two of them are, in [0, 1].</summary>
    private static double Gulf(WorldState world, Figure first, Figure second)
    {
        double gulf = Math.Abs(Standing(world, first) - Standing(world, second));
        return DetMath.Clamp01(gulf);
    }

    private static double Standing(WorldState world, Figure figure)
    {
        if (world.Civilizations.Contains(figure.CivilizationId)
            && world.Civilizations[figure.CivilizationId].CurrentRulerId == figure.Id)
        {
            return 1.00;
        }

        if (figure.Offices.Exists(office => office.ToYear is null)) return 0.55;
        if (!figure.DynastyId.IsNone) return 0.35;

        return 0.10;
    }

    /// <summary>What a person is in a position to do for somebody, which is who does the favour.</summary>
    private static double Means(Figure figure, int year)
    {
        double means = figure.Offices.Exists(office => office.ToYear is null) ? 0.50 : 0.0;
        if (!figure.DynastyId.IsNone) means += 0.25;
        if (figure.AgeIn(year) >= 40) means += 0.10;
        return means;
    }

    /// <summary>Which circumstance a beginning is credited to, from what the pair already share.</summary>
    private static AffinityOrigin Origin(FigureBond? bond)
    {
        if (bond is null) return AffinityOrigin.SharedResidence;
        if (bond.Kinds.HasFlag(BondKind.Companion)) return AffinityOrigin.SharedCampaign;

        BondKind service = BondKind.Patron
            | BondKind.Client
            | BondKind.Mentor
            | BondKind.Apprentice
            | BondKind.Guardian
            | BondKind.Ward;
        if ((bond.Kinds & service) != BondKind.None) return AffinityOrigin.SharedService;

        return AffinityOrigin.SharedResidence;
    }

    private static EventKind SourceOf(AffinityOrigin origin) => origin switch
    {
        AffinityOrigin.SharedCampaign => EventKind.BattleFought,
        AffinityOrigin.SharedService => EventKind.OfficeGranted,
        _ => EventKind.AcquaintanceFormed,
    };

    /// <summary>
    /// Whether the two are close enough for a friendship to survive at all.
    /// </summary>
    /// <remarks>
    /// A realm, for the reason a quarrel uses one: courts move, and requiring the same town to keep
    /// a friendship alive would end one every time a governor took up a posting. The same town is
    /// what is required to <em>advance</em> it, which is a different question and asked separately.
    /// </remarks>
    private static bool InReach(WorldState world, Figure first, Figure second) =>
        first.CivilizationId == second.CivilizationId
        && world.Civilizations.Contains(first.CivilizationId);

    /// <summary>Whether this person is somebody the model follows through an ordinary year.</summary>
    private static bool Eligible(WorldState world, Figure figure, int year)
    {
        if (!figure.IsAlive) return false;
        if (figure.AgeIn(year) < Succession.MajorityAge) return false;
        if (!world.Civilizations.Contains(figure.CivilizationId)) return false;

        return world.Civilizations[figure.CivilizationId].IsActive;
    }

    /// <summary>Whether there is room for another.</summary>
    private static bool Available(Figure figure)
    {
        int open = 0;
        foreach (FigureAffinity affinity in figure.Affinities)
        {
            if (affinity.IsOpen) open++;
        }

        return open < OpenCapacity;
    }

    /// <summary>
    /// Whether these two already have a record, of any age.
    /// </summary>
    /// <remarks>
    /// One record per pair, ever. A second one would make "how long these two have known each
    /// other" unanswerable from either page, which is most of what the record is for.
    /// </remarks>
    private static bool Known(Figure first, Figure second)
    {
        foreach (FigureAffinity affinity in first.Affinities)
        {
            if (affinity.Involves(second.Id)) return true;
        }

        return false;
    }

    private static int OpenedBy(Figure figure)
    {
        int opened = 0;
        foreach (FigureAffinity affinity in figure.Affinities)
        {
            if (affinity.OpenerId == figure.Id) opened++;
        }

        return opened;
    }

    /// <summary>
    /// One stream per pair, per year, per question.
    /// </summary>
    /// <remarks>
    /// Keyed on both people rather than on iteration order, so that what happens between two of
    /// them is the same whoever else shared their town that year.
    /// </remarks>
    private static IRng Fork(
        WorldState world, Figure first, Figure second, int year, string question)
    {
        // Ordered, because the pair is unordered for every question except who turned on whom, and
        // an unordered pair keyed by argument position would be two different streams.
        (EntityId low, EntityId high) = first.Id.CompareTo(second.Id) <= 0
            ? (first.Id, second.Id)
            : (second.Id, first.Id);

        return world.Root
            .Fork("affinity", low.ToDiscriminator())
            .Fork("with", high.ToDiscriminator())
            .Fork(question, year);
    }

    private static string OriginDetail(AffinityOrigin origin) => origin switch
    {
        AffinityOrigin.SharedCampaign => "the campaign they had shared",
        AffinityOrigin.SharedService => "the service they had shared",
        _ => "the town they shared",
    };

    // "a wrong they held against them" used two unnamed pronouns for two different people in one
    // clause, which a reader can only resolve by guessing — the failure mode this ladder's whole
    // pronoun policy exists to avoid. Rather than pick a pronoun and risk binding it to the wrong
    // party, the grudge case says what the wrong was without saying whose it was: the surrounding
    // template ("{subject} fell out with {object}, over ...") already carries that.
    private static string TurnDetail(bool quarrelling, bool plotting) =>
        plotting
            ? "a design on their life"
            : quarrelling
                ? "the quarrel between them"
                : "an old grievance";

    /// <summary>How the rung reads on the friendship's own record, where both parties are named.</summary>
    private static string StageDetail(AffinityStage stage) => stage switch
    {
        AffinityStage.Kindness => "stepped in to help them",
        AffinityStage.Confidence => "trusted them with a secret",
        AffinityStage.Friendship => "openly called them a friend",
        AffinityStage.Lover => "came to love them",
        _ => "came to know them",
    };

    /// <summary>
    /// The same act as a bare transitive verb, so a chronicle line can supply its own subject —
    /// a name in the world line, a pronoun on the figure's own page — and then its own object.
    /// </summary>
    /// <remarks>
    /// One spelling now covers all three clauses that use it: the world line names the subject
    /// ("{subject} {data:act} {object}"), and the figure's own page puts a pronoun in front of it
    /// on the acting party's side ("{they:self} {data:act} {other}") rather than opening on a bare,
    /// capitalised verb the way this used to. A bare verb with no subject reads as a fragment even
    /// when the page it is on makes the actor obvious, and it reads as outright wrong here because
    /// {other} is named right after it — a second person in the sentence with nobody performing the
    /// verb on them. Every entry below must therefore parse as a complete sentence once a subject —
    /// a name or a pronoun — is put in front of it.
    /// </remarks>
    private static string StageVerb(AffinityStage stage) => stage switch
    {
        AffinityStage.Kindness => "stepped in to help",
        AffinityStage.Confidence => "confided in",
        AffinityStage.Friendship => "befriended",
        AffinityStage.Lover => "fell in love with",
        _ => "came to know",
    };
}
