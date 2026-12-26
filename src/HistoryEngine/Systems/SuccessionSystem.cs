using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;
using HistoryEngine.World;

namespace HistoryEngine.Systems;

/// <summary>
/// Fills empty thrones: heirs, elections, regencies, disputes, and the failure of houses.
/// </summary>
/// <remarks>
/// <para>Runs immediately after <see cref="FigureLifecycleSystem"/> and depends on that ordering —
/// a ruler who dies this year is replaced this year, so a chronicle never contains an unexplained
/// gap in a line. That dependency is why <see cref="Simulator.SystemOrder"/> is part of the run's
/// identity.</para>
///
/// <para><b>Three ways a throne changes hands</b>, and all three had to exist before any of them
/// read as history. An heir inherits it, which is the ordinary case. A house fails to produce one
/// and the crown passes to a house that married into the realm — or, when there is nobody at all,
/// to somebody the chronicle had not been following, which is the pre-dynastic behaviour demoted
/// to the exception it always was. And in a realm that elects its rulers the office simply falls
/// vacant on schedule, which is what makes a republic's chronicle look nothing like a
/// monarchy's.</para>
/// </remarks>
public sealed class SuccessionSystem : ISystem
{
    /// <summary>Chance of a contested succession at zero aggression, before the culture's own is added.</summary>
    private const double DisputeFloor = 0.06;

    /// <summary>Additional dispute chance at full <see cref="CultureValues.Aggression"/>.</summary>
    private const double DisputeFromAggression = 0.28;

    /// <summary>What is left of that chance when the late ruler adopted someone in good time.</summary>
    private const double DisputeOverAnAdoptedHeir = 0.5;

    /// <summary>Odds the presumed successor still carries a disputed succession.</summary>
    private const double StrongerClaimPrevails = 0.7;

    /// <summary>Odds the losing claimant does not survive having lost.</summary>
    private const double LoserIsExecuted = 0.35;

    /// <summary>How far the realm's own preference can move a disputed succession.</summary>
    /// <remarks>
    /// Smaller than the elective ballot's swing, deliberately. A dispute is settled by whoever can
    /// bring more men to the capital; that the realm would rather have one of them is a thumb on
    /// that scale and not the scale itself.
    /// </remarks>
    private const double DisputeSwing = 0.25;

    public string Name => "succession";

    public Cadence Cadence => Cadence.Annual;

    public void Tick(WorldState world, Stamp now)
    {
        int year = now.Year;

        IRng rng = world.Root.Fork(Name, year);

        foreach (Civilization civilization in world.ActiveCivilizations())
        {
            Culture culture = world.CultureOf(civilization);

            // A coronation names the place it happened, so a realm whose seat has been abandoned
            // needs a new one before anyone can be crowned there.
            EnsureCapital(world, civilization, year);
            VacateIfDead(world, civilization);

            if (!civilization.CurrentRulerId.IsNone)
            {
                if (!TermHasRun(civilization, culture, year)
                    || world.History?.Casting.Seated(world, civilization, year) == true)
                {
                    ReviewRegency(world, civilization, year);
                    Adoption.Consider(world, civilization, culture, year, rng);
                    continue;
                }

                StandDown(world, civilization, culture, year);
            }

            if (world.History?.LeavesVacant(civilization.Id) == true) continue;

            Crown(world, civilization, culture, year, rng);
        }
    }

    /// <summary>
    /// Empties a throne whose holder is dead, however that came to be missed.
    /// </summary>
    /// <remarks>
    /// A death normally vacates its own throne. This is the belt to that braces, and it is here
    /// because the failure mode is silent and permanent rather than loud: a realm whose ruler is
    /// dead but still recorded is simply skipped every year afterwards, so it holds no more
    /// successions and its chronicle quietly stops — which reads as a realm that happened to have
    /// nothing happen for two centuries, not as a bug.
    /// </remarks>
    private static void VacateIfDead(WorldState world, Civilization civilization)
    {
        if (world.Figures.Contains(civilization.CurrentRulerId)
            && !world.Figures[civilization.CurrentRulerId].IsAlive)
        {
            civilization.CurrentRulerId = EntityId.None;
        }

        if (world.Figures.Contains(civilization.RegentId)
            && !world.Figures[civilization.RegentId].IsAlive)
        {
            civilization.RegentId = EntityId.None;
        }
    }

    private static bool TermHasRun(Civilization civilization, Culture culture, int year) =>
        culture.TermYears > 0 && year - civilization.RulerSinceYear >= culture.TermYears;

    /// <summary>Ends a fixed term. The office falls vacant with its holder still alive.</summary>
    private static void StandDown(
        WorldState world, Civilization civilization, Culture culture, int year)
    {
        Figure ruler = world.Figures[civilization.CurrentRulerId];
        ruler.EndOffice(OfficeKind.Ruler, year);
        Occupations.Sync(world, ruler, year);
        Conspiracies.EndAtLossOfThrone(world, ruler, year);

        civilization.CurrentRulerId = EntityId.None;
        civilization.RegentId = EntityId.None;

        world.Chronicle.Record(
            year,
            EventKind.RulerTermEnded,
            ruler.Id,
            obj: civilization.Id,
            data: Chronicle.Data(
                ("title", culture.RulerTitle),
                ("years", Chronicle.Years(year - civilization.RulerSinceYear))));
    }

    internal static void Crown(
        WorldState world, Civilization civilization, Culture culture, int year, IRng rng)
    {
        EntityId outgoing = civilization.RulerIds.Count > 0
            ? civilization.RulerIds[civilization.RulerIds.Count - 1]
            : EntityId.None;

        Figure? adopted = culture.Succession == SuccessionLaw.Adoptive
            ? Adoption.HeirOf(world, civilization)
            : null;

        List<Figure> line = culture.Succession == SuccessionLaw.Adoptive
            ? AdoptiveLine(world, civilization, culture, outgoing, adopted)
            : Succession.Claimants(world, civilization, culture, outgoing);

        if (world.History?.Casting.Next(world, civilization, year) is { } role)
        {
            CrownAsWritten(world, civilization, culture, role, line, adopted, outgoing, year, rng);
            return;
        }

        if (line.Count == 0)
        {
            CrownWithoutAnHeir(world, civilization, culture, year, outgoing, rng);
            return;
        }

        Figure presumed = culture.Succession == SuccessionLaw.Elective
            ? Elect(world, civilization, culture, line, rng)
            : line[0];

        Figure heir = Contest(
            world, civilization, culture, line, presumed, adopted, year, rng, out string claim);

        Houses.Enthrone(world, civilization, culture, heir, year, claim);
        ReviewRegency(world, civilization, year);
    }

    /// <summary>The crown of a people whose history says who may have it, or who has it.</summary>
    /// <remarks>
    /// The realm's own law is asked first, and its answer kept whenever it does not contradict the
    /// author. Only then the rest of the realm, and only then somebody nobody had heard of.
    /// </remarks>
    private static void CrownAsWritten(
        WorldState world,
        Civilization civilization,
        Culture culture,
        Role role,
        List<Figure> line,
        Figure? adopted,
        EntityId outgoing,
        int year,
        IRng rng)
    {
        bool Suits(Figure figure) => role.Suits(world, civilization, culture, figure, year);

        // Birth gives a crown at any age. An electorate that can choose does not choose a child.
        bool elective = culture.Succession == SuccessionLaw.Elective;
        string claim = ClaimLabel(culture.Succession, adopted is not null);
        Figure? heir = role.Person is { IsAlive: true } known ? known : null;

        if (heir is null)
        {
            List<Figure> fit = line.FindAll(Suits);
            if (elective) fit = role.Elders(fit, orAnyone: false);

            if (fit.Count > 0)
            {
                heir = elective
                    ? Elect(world, civilization, culture, fit, rng)
                    : fit[0];
                if (!role.Bound)
                {
                    heir = Contest(world, civilization, culture, fit, heir, adopted, year, rng, out claim);
                }
            }
        }

        if (heir is null)
        {
            List<Figure> realm = role.Elders(
                Adoption.Worthiest(world, civilization, culture, ruler: null, outgoing).FindAll(Suits),
                orAnyone: !elective || world.History!.Forbids(civilization.Id, Prohibition.OtherHouse, year));
            if (realm.Count > 0) heir = realm[0];
        }

        if (heir is null)
        {
            heir = world.History!.Casting.Invent(world, civilization, culture, role, year, rng);
            if (heir.DynastyId != civilization.RulingDynastyId && !heir.DynastyId.IsNone)
            {
                claim = "at the founding of a new house";
            }
        }

        if (adopted is not null && heir.Id != adopted.Id && claim == "as the adopted heir")
        {
            claim = "after a disputed succession";
        }

        world.History!.Casting.Take(world, role, heir, year);
        Houses.Enthrone(world, civilization, culture, heir, year, claim);
        ReviewRegency(world, civilization, year);
    }

    /// <summary>The adopted heir, then everyone else the realm would think worthy of it.</summary>
    private static List<Figure> AdoptiveLine(
        WorldState world, Civilization civilization, Culture culture, EntityId outgoing, Figure? adopted)
    {
        List<Figure> line = Adoption.Worthiest(world, civilization, culture, ruler: null, outgoing);
        if (adopted is null) return line;

        line.Remove(adopted);
        line.Insert(0, adopted);
        return line;
    }

    /// <summary>
    /// Gives the strongest passed-over claimant a chance to press their case.
    /// </summary>
    /// <remarks>
    /// <para>Without this a line of succession is a queue and every reign begins the same way.
    /// A contested one is where <see cref="CultureValues.Aggression"/> earns its keep outside the
    /// war systems: an aggressive people settles its successions the way it settles everything
    /// else, and its chronicle carries the executed brothers to show for it.</para>
    ///
    /// <para>Elections are contested on the same terms as inheritances, and for the same reason —
    /// a ballot that passes over the man with the best claim has made an enemy exactly as an
    /// inheritance would. It is also what keeps the elective realms, which hold far the most
    /// successions, from being the placid ones.</para>
    /// </remarks>
    private static Figure Contest(
        WorldState world,
        Civilization civilization,
        Culture culture,
        List<Figure> line,
        Figure presumed,
        Figure? adopted,
        int year,
        IRng rng,
        out string claim)
    {
        claim = ClaimLabel(culture.Succession, adopted is not null);

        Figure? rival = null;
        for (int i = 0; i < line.Count; i++)
        {
            if (line[i].Id == presumed.Id) continue;

            rival = line[i];
            break;
        }

        if (rival is null) return presumed;

        double chance = DisputeFloor + DisputeFromAggression * culture.Values.Aggression;
        if (culture.Succession == SuccessionLaw.Adoptive)
        {
            // The whole of the law is that the last ruler decides. Where they did, there is little
            // left to argue; where they did not, nobody has a better right than anybody else.
            chance = adopted is null ? 1.0 : chance * DisputeOverAnAdoptedHeir;
        }

        if (!rng.Chance(chance)) return presumed;

        // Which of the two the realm would rather have is worth something once swords are drawn:
        // the rival with the better claim on the country's sympathies finds more of it willing to
        // fight for him. This is how "the realm backed the brother who promised war" happens under
        // primogeniture, with no second system and nobody casting a ballot in a kingdom.
        Disposition wanted = Succession.Wanted(world, civilization, culture);
        double forPresumed = Succession.Favour(presumed, wanted);
        double forRival = Succession.Favour(rival, wanted);

        double edge = (forPresumed - forRival) / (forPresumed + forRival);

        bool presumedWins = rng.Chance(
            DetMath.Clamp01(StrongerClaimPrevails + (edge * DisputeSwing)));
        Figure winner = presumedWins ? presumed : rival;
        Figure loser = presumedWins ? rival : presumed;

        world.Chronicle.Record(
            year,
            EventKind.SuccessionDisputed,
            winner.Id,
            obj: loser.Id,
            location: civilization.CapitalId);

        if (rng.Chance(LoserIsExecuted))
        {
            Houses.Die(world, loser, year, DeathCause.Execution);
        }
        else
        {
            // A claimant who kept his head keeps the grievance too. Until now a contested
            // succession left nothing behind unless it killed someone, which made the loser of
            // every survivable dispute a person the rest of the chronicle had no reason to
            // mention again.
            LifeStories.AddRivalry(
                loser,
                winner,
                year,
                EventKind.SuccessionDisputed,
                civilization.CapitalId,
                grievance: 0.58,
                sourceEntity: civilization.Id);
            LifeStories.Remember(
                loser,
                MemoryKind.Humiliation,
                year,
                EventKind.SuccessionDisputed,
                winner.Id,
                civilization.CapitalId,
                0.84);
            Disputes.Consider(
                world,
                loser,
                winner,
                DisputeCause.SuccessionPassedOver,
                EventKind.SuccessionDisputed,
                civilization.Id,
                year);
        }

        claim = "after a disputed succession";
        return winner;
    }

    /// <summary>
    /// Weighted draw across the strongest claims, so an election is not simply the heir.
    /// </summary>
    /// <remarks>
    /// <para>Each place on the ballot is weighted by its claim and then scaled by how much the
    /// realm actually wants that person — a people lately bled prefers the cousin who is not
    /// spoiling for a war, and a realm under a fervent establishment prefers the devout one.</para>
    ///
    /// <para><b>Claim remains the dominant term.</b> Even the least-wanted first claimant outweighs
    /// the most-wanted fourth, which is the invariant that keeps an elective realm dynastic; see
    /// <see cref="Succession.MinFavour"/> for what goes wrong without it.</para>
    /// </remarks>
    private static Figure Elect(
        WorldState world, Civilization civilization, Culture culture, List<Figure> line, IRng rng)
    {
        int pool = Math.Min(Succession.ElectorateSize, line.Count);
        Disposition wanted = Succession.Wanted(world, civilization, culture);

        var weights = new double[pool];
        double total = 0.0;

        for (int i = 0; i < pool; i++)
        {
            weights[i] = Succession.BallotWeights[i] * Succession.Favour(line[i], wanted);
            total += weights[i];
        }

        double roll = rng.NextDouble() * total;

        for (int i = 0; i < pool; i++)
        {
            roll -= weights[i];
            if (roll < 0.0) return line[i];
        }

        return line[pool - 1];
    }

    /// <summary>
    /// The crown when the ruling house cannot supply a successor.
    /// </summary>
    /// <remarks>
    /// <para>Reaching here does not mean the house is extinct, and the two must not be conflated.
    /// An agnatic house reduced to daughters has plenty of living members and still cannot produce
    /// a king; those daughters go on to carry their father's claim into another house's nursery.
    /// Extinction proper is detected at the graveside, in <see cref="Houses.Die"/>.</para>
    ///
    /// <para>The crown is offered outward in order of how much the realm already knows the person:
    /// the late ruler's widowed consort, then any house that has settled here, and only then a
    /// stranger — which is the pre-dynastic behaviour, kept as the last resort it always was.</para>
    /// </remarks>
    private static void CrownWithoutAnHeir(
        WorldState world,
        Civilization civilization,
        Culture culture,
        int year,
        EntityId outgoing,
        IRng rng)
    {
        // The house has failed, but the realm's law has not. An agnatic people that would not
        // crown a daughter of its own house will not crown a stranger's either.
        bool Acceptable(Figure candidate) =>
            candidate.IsAlive
            && candidate.AgeIn(year) >= Succession.MajorityAge
            && !Succession.HoldsAThrone(world, candidate)
            && (culture.Succession != SuccessionLaw.Agnatic || candidate.Sex == Sex.Male);

        Figure? successor = ConsortOf(world, outgoing, Acceptable)
            ?? ResidentOutsider(world, civilization, Acceptable, rng);

        // Whoever it turns out to be, the crown is not handed to a house already ruling next door
        // when the realm has anyone else — the same balance an elective ballot strikes.
        if (successor is not null && Succession.RulesElsewhere(world, successor, civilization))
        {
            successor = ResidentOutsider(
                world,
                civilization,
                candidate => Acceptable(candidate)
                    && !Succession.RulesElsewhere(world, candidate, civilization),
                rng) ?? successor;
        }

        string claim = successor is not null
            ? "by right of marriage into the house"
            : "at the founding of a new house";

        successor ??= Houses.FoundDynasty(world, civilization, culture, year, rng);

        Houses.Enthrone(world, civilization, culture, successor, year, claim);
        ReviewRegency(world, civilization, year);
    }

    /// <summary>
    /// The last ruler's surviving consort, if they bring a house of their own.
    /// </summary>
    /// <remarks>
    /// Read from <see cref="Figure.SpouseIds"/> rather than <see cref="Figure.SpouseId"/>, since a
    /// death clears the live link on both sides — the marriage is over, but the widow's claim to
    /// have been married to a king is not.
    /// </remarks>
    private static Figure? ConsortOf(
        WorldState world, EntityId rulerId, Func<Figure, bool> acceptable)
    {
        if (!world.Figures.Contains(rulerId)) return null;

        Figure ruler = world.Figures[rulerId];

        for (int i = ruler.SpouseIds.Count - 1; i >= 0; i--)
        {
            Figure consort = world.Figures[ruler.SpouseIds[i]];

            if (consort.DynastyId.IsNone || !acceptable(consort)) continue;

            return consort;
        }

        return null;
    }

    /// <summary>An adult of some other house already living in the realm, if there is one.</summary>
    private static Figure? ResidentOutsider(
        WorldState world, Civilization civilization, Func<Figure, bool> acceptable, IRng rng)
    {
        var candidates = new List<Figure>();

        foreach (Dynasty house in world.Dynasties)
        {
            if (house.Id == civilization.RulingDynastyId) continue;

            foreach (EntityId id in house.MemberIds)
            {
                Figure member = world.Figures[id];

                if (member.CivilizationId != civilization.Id || !acceptable(member)) continue;

                candidates.Add(member);
            }
        }

        return candidates.Count == 0 ? null : rng.Pick(candidates);
    }

    /// <summary>Begins, transfers or ends a regency, according to the ruler's age.</summary>
    private static void ReviewRegency(WorldState world, Civilization civilization, int year)
    {
        if (civilization.CurrentRulerId.IsNone) return;

        Figure ruler = world.Figures[civilization.CurrentRulerId];

        if (ruler.AgeIn(year) >= Succession.MajorityAge)
        {
            if (civilization.RegentId.IsNone) return;

            if (world.Figures.Contains(civilization.RegentId))
            {
                Figure holder = world.Figures[civilization.RegentId];
                holder.EndOffice(OfficeKind.Regent, year);
                Occupations.Sync(world, holder, year);
            }

            civilization.RegentId = EntityId.None;

            world.Chronicle.Record(
                year, EventKind.RegencyEnded, ruler.Id, obj: civilization.Id);
            return;
        }

        bool standing = world.Figures.Contains(civilization.RegentId)
            && world.Figures[civilization.RegentId].IsAlive;

        if (standing) return;

        Figure? regent = ChooseRegent(world, civilization, ruler, year);
        if (regent is null) return;

        civilization.RegentId = regent.Id;

        // A regent governs from the child's court. A parent living abroad — the usual case,
        // a mother who married out — is the person the walk prefers, and leaving them where
        // they are would put the office in one realm and its holder in another.
        regent.CivilizationId = civilization.Id;

        // Without household here: the code just below already moves the one other household
        // member this figure might have — the consort — and it does so with checks (not a ruling
        // monarch elsewhere, not holding some other office) that `Settle`'s own generic household
        // pass does not know to make. Turning this on would let the generic pass move the consort
        // first, unguarded, before those checks ever run, which is the exact mistake they exist to
        // prevent one call down. A regent's unmarried, unestablished children with no office of
        // their own are the one household member this leaves uncarried; bringing them too wants
        // the consort-move below folded into `Settle` itself rather than duplicated here, which is
        // out of scope for this change.
        Houses.Settle(world, regent, civilization.CapitalId, ResidenceReason.Regency, year);

        if (world.Figures.Contains(regent.SpouseId))
        {
            Figure consort = world.Figures[regent.SpouseId];
            OfficeHolding? held = consort.CurrentOffice;
            if (!Succession.HoldsAThrone(world, consort)
                && (held is null || held.Kind == OfficeKind.Consort))
            {
                consort.CivilizationId = civilization.Id;

                // With household, now that the guards above have already cleared this consort to
                // move: a regent's spouse can have children of their own from an earlier marriage,
                // not among `regent.ChildIds`, and those children deserve the same rule everyone
                // else's do. Harmless where they are the same children the call above already
                // moved, or where the regent has already arrived and this is a no-op — `Settle`
                // declines a move to an address already held.
                Houses.Settle(
                    world,
                    consort,
                    regent.ResidenceSettlementId,
                    ResidenceReason.Regency,
                    year,
                    withHousehold: true);
            }
        }

        regent.Offices.Add(
            new OfficeHolding(OfficeKind.Regent, "Regent", civilization.Id, year, null)
            {
                ScopeId = ruler.Id,
                Claim = "for a ruler under age",
            });

        world.Chronicle.Record(
            year,
            EventKind.RegencyBegan,
            regent.Id,
            obj: ruler.Id,
            location: civilization.CapitalId,
            data: Chronicle.Data(("age", Chronicle.Years(ruler.AgeIn(year)))));

        Occupations.Sync(world, regent, year);
    }

    /// <summary>
    /// Who governs for a child ruler: their mother first, then the eldest of the house.
    /// </summary>
    /// <remarks>
    /// The mother is preferred because she is the one person whose interest in the child's reign
    /// is not also a claim to replace it — which is exactly the reasoning that produced so many
    /// historical queen regents.
    /// </remarks>
    private static Figure? ChooseRegent(
        WorldState world, Civilization civilization, Figure ruler, int year)
    {
        bool Eligible(Figure candidate)
        {
            if (!candidate.IsAlive || candidate.Id == ruler.Id) return false;
            if (candidate.AgeIn(year) < Succession.MajorityAge) return false;
            if (Succession.HoldsAThrone(world, candidate)) return false;

            // A sitting officer of another realm cannot come to govern here without taking
            // their post with them. A consort may: that office moves with the person.
            OfficeHolding? held = candidate.CurrentOffice;
            return held is null
                   || held.Kind == OfficeKind.Consort
                   || held.CivilizationId == civilization.Id;
        }

        foreach (EntityId parentId in ruler.Parents())
        {
            Figure parent = world.Figures[parentId];
            if (Eligible(parent)) return parent;
        }

        // Then the crowned consort, who is usually the mother and has already been taken above —
        // but not always. A child ruler whose own parents are dead still has a dowager with a
        // public standing and no claim of her own, and she outranks the eldest cousin for exactly
        // the reason the mother does: her interest in the reign is not a claim to replace it.
        Figure? dowager = Offices.HolderOf(world, civilization, OfficeKind.Consort);
        if (dowager is not null && Eligible(dowager)) return dowager;

        Figure? eldest = null;
        foreach (Figure relative in Succession.Kin(world, civilization))
        {
            if (!Eligible(relative)) continue;

            if (eldest is null
                || relative.BirthYear < eldest.BirthYear
                || (relative.BirthYear == eldest.BirthYear && relative.Id.CompareTo(eldest.Id) < 0))
            {
                eldest = relative;
            }
        }

        return eldest;
    }

    /// <summary>Repoints a civilization's capital if the current one is gone.</summary>
    internal static void EnsureCapital(WorldState world, Civilization civilization, int year)
    {
        bool capitalStands = !civilization.CapitalId.IsNone
            && world.Settlements.Contains(civilization.CapitalId)
            && world.Settlements[civilization.CapitalId].IsActive
            && world.Settlements[civilization.CapitalId].CivilizationId == civilization.Id;

        if (capitalStands)
        {
            world.Settlements[civilization.CapitalId].IsCapital = true;
            return;
        }

        Settlement? replacement = null;
        foreach (Settlement candidate in world.ActiveSettlementsOf(civilization))
        {
            // Largest surviving settlement, id breaking ties.
            if (replacement is null
                || candidate.Population > replacement.Population
                || (candidate.Population == replacement.Population
                    && candidate.Id.CompareTo(replacement.Id) < 0))
            {
                replacement = candidate;
            }
        }

        if (replacement is null) return;

        if (!civilization.CapitalId.IsNone && world.Settlements.Contains(civilization.CapitalId))
        {
            world.Settlements[civilization.CapitalId].IsCapital = false;
        }

        replacement.IsCapital = true;
        civilization.CapitalId = replacement.Id;

        world.Chronicle.Record(
            year, EventKind.CapitalMoved, civilization.Id, location: replacement.Id);
    }

    private static string ClaimLabel(SuccessionLaw law, bool adopted) => law switch
    {
        SuccessionLaw.Adoptive when adopted => "as the adopted heir",
        SuccessionLaw.Adoptive => "though no heir had been adopted",
        SuccessionLaw.Agnatic => "by right of birth in the male line",
        SuccessionLaw.Seniority => "as the eldest of the house",
        SuccessionLaw.Elective => "by the election of the realm",
        _ => "by right of birth",
    };
}
