using System.Globalization;
using HistoryEngine.Core;
using HistoryEngine.Entities;
using HistoryEngine.Events;
using HistoryEngine.Peoples;

namespace HistoryEngine.World;

/// <summary>
/// Creating people, founding houses, and putting someone on a throne.
/// </summary>
/// <remarks>
/// The mutating counterpart to <see cref="Succession"/>, which only reads. Both the world builder
/// and the succession system need these, and having one copy is what guarantees that the first
/// ruler of a realm is assembled exactly like its hundredth — the alternative is a founding path
/// that quietly diverges from the running one and only shows up as an entity the viewer cannot
/// resolve.
/// </remarks>
public static class Houses
{
    /// <summary>Age range a figure who arrives already grown is given.</summary>
    private const int AdultMinAge = 20;

    private const int AdultMaxAge = 34;

    /// <summary>Adds a new person to the record.</summary>
    /// <remarks>
    /// No birth event: a figure created grown was born before anyone was writing this down, and
    /// events are appended in non-decreasing year order, so back-dating one is not available even
    /// if it were wanted. Only children born inside the chronicle get a birth.
    /// </remarks>
    public static Figure NewFigure(
        WorldState world,
        Civilization civilization,
        Culture culture,
        Sex sex,
        int birthYear,
        EntityId birthSettlementId = default,
        Figure? mother = null,
        Figure? father = null)
    {
        EntityId id = world.Figures.NextId;
        EntityId bornAt = birthSettlementId.IsNone ? civilization.CapitalId : birthSettlementId;
        EntityId faithId = FaithFor(world, civilization, culture, bornAt, mother, father);
        FaithCharacter? teaching = world.Religions.Contains(faithId)
            ? world.Religions[faithId].Character
            : null;

        var figure = new Figure(
            id,
            civilization.Id,
            culture.Id,
            world.Names.ForFigure(id, culture, sex),
            sex,
            birthYear)
        {
            BirthSettlementId = bornAt,

            // Everyone starts where they were born. Office-holders who serve elsewhere overwrite
            // this; everyone else used to infer "at the capital" from the absence of an address,
            // which works until somebody needs to know where a figure with no office actually is.
            ResidenceSettlementId = bornAt,
            ReligionId = faithId,

            // Forked on the figure's own id, so a person's character cannot depend on how many
            // people were born before them — and, because a fork consumes nothing from its
            // parent, adding this drew no number away from any stream that already existed.
            // The faith tints the roll without consuming it, so a worldly sibling of a devout
            // one still drew the same numbers.
            Disposition = Disposition.Roll(
                culture, world.Root.Fork("disposition", id.ToDiscriminator()), teaching),
        };

        // Everyone's history starts where they were born, seeded rather than recorded: the birth
        // is already in the chronicle, and a removal line for it would say the same thing twice.
        if (world.Settlements.Contains(bornAt))
        {
            figure.Residences.Add(new Residence(bornAt, birthYear, ResidenceReason.Birth));
        }

        world.Figures.Add(figure);
        return figure;
    }

    /// <summary>
    /// The faith a new person is raised in: the birthplace first, then a parent, then the realm.
    /// </summary>
    /// <remarks>
    /// Place before blood, because congregations are settlements. A child born in a converted
    /// capital follows what that capital follows, even if a foreign parent kept another church;
    /// a child born before any faith has reached the town can still inherit one from a parent
    /// who already holds it. The realm is the last resort — the same answer
    /// <see cref="WorldState.FaithOf(Civilization)"/> already gives everyone else.
    /// </remarks>
    public static EntityId FaithFor(
        WorldState world,
        Civilization civilization,
        Culture culture,
        EntityId birthSettlementId,
        Figure? mother = null,
        Figure? father = null)
    {
        // A people with one faith of its own hands it down wherever its children are born, and nobody else's.
        if (world.OwnFaithOf(culture.Id) is { } own) return own.Id;

        bool Open(EntityId faith) => !faith.IsNone && world.MayHold(civilization.Id, faith);

        if (world.Settlements.Contains(birthSettlementId))
        {
            EntityId held = world.Settlements[birthSettlementId].ReligionId;
            if (Open(held)) return held;
        }

        if (mother is not null && Open(mother.ReligionId)) return mother.ReligionId;
        if (father is not null && Open(father.ReligionId)) return father.ReligionId;

        return civilization.StateReligionId;
    }

    /// <summary>
    /// Raises a new house around a founder who appears from outside the record.
    /// </summary>
    /// <remarks>
    /// The old pre-dynastic behaviour, kept deliberately and demoted to what it always honestly
    /// was: the fallback for when no claimant exists. A house that dies out is replaced by
    /// somebody the chronicle had not been following, which is exactly how that goes.
    /// </remarks>
    internal static Figure FoundDynasty(
        WorldState world, Civilization civilization, Culture culture, int year, IRng rng, Role? role = null)
    {
        Sex sex = culture.Succession == SuccessionLaw.Agnatic
            ? Sex.Male
            : rng.Chance(0.5) ? Sex.Male : Sex.Female;

        int born = year - rng.NextInt(AdultMinAge, AdultMaxAge + 1);

        // Drawn either way, so what an author says of a founder moves nothing else.
        if (role is not null)
        {
            sex = role.Sex ?? sex;
            if (role.BirthYear.HasValue || role.Until > year) born = role.Born(year, rng.Fork("written"));
        }

        Figure founder = NewFigure(world, civilization, culture, sex, born);

        EntityId dynastyId = world.Dynasties.NextId;
        var house = new Dynasty(
            dynastyId,
            culture.Id,
            world.Names.ForDynasty(dynastyId, culture),
            year,
            founder.Id,
            civilization.Id);

        world.Dynasties.Add(house);
        founder.DynastyId = dynastyId;
        founder.Occupation = Occupation.Court;

        world.Chronicle.Record(
            year,
            EventKind.DynastyFounded,
            dynastyId,
            obj: founder.Id,
            location: civilization.CapitalId);

        return founder;
    }

    /// <summary>
    /// Raises a house around someone the chronicle already follows.
    /// </summary>
    /// <remarks>
    /// <para>The counterpart to <see cref="FoundDynasty"/> for a figure who took a throne rather
    /// than appearing to fill one. A town-chosen governor who seizes a seat, or who breaks their
    /// province away, already has a spouse and children; crowning them without a house would leave
    /// those children of no house, and the new line would die with the person the rising just
    /// installed.</para>
    ///
    /// <para>Does nothing when they already belong to a house — a cadet who secedes keeps theirs,
    /// which is how one family comes to hold two thrones. Adopts living descendants who have no
    /// house of their own, so the first generation a notable was already followed for becomes the
    /// first generation of the house.</para>
    /// </remarks>
    public static void RaiseHouse(
        WorldState world, Civilization civilization, Culture culture, Figure founder, int year)
    {
        if (!founder.DynastyId.IsNone) return;

        EntityId dynastyId = world.Dynasties.NextId;
        var house = new Dynasty(
            dynastyId,
            culture.Id,
            world.Names.ForDynasty(dynastyId, culture),
            year,
            founder.Id,
            civilization.Id);

        world.Dynasties.Add(house);
        founder.DynastyId = dynastyId;
        AdoptLine(world, house, founder);

        world.Chronicle.Record(
            year,
            EventKind.DynastyFounded,
            dynastyId,
            obj: founder.Id,
            location: civilization.CapitalId);
    }

    /// <summary>
    /// Folds a notable's already-recorded children into the house just raised around them.
    /// </summary>
    private static void AdoptLine(WorldState world, Dynasty house, Figure parent)
    {
        foreach (EntityId childId in parent.ChildIds)
        {
            if (!world.Figures.Contains(childId)) continue;

            Figure child = world.Figures[childId];
            if (!child.DynastyId.IsNone) continue;

            child.DynastyId = house.Id;
            house.MemberIds.Add(child.Id);
            AdoptLine(world, house, child);
        }
    }

    /// <summary>
    /// Takes a grown person into a house that is not theirs by birth, and out of the one that was.
    /// </summary>
    /// <remarks>
    /// Out of the old one entirely, because a house stands for as long as somebody on its roll is
    /// alive: left on both, an adopted heir would keep a family going that has nobody in it.
    /// Children who already have a house keep it.
    /// </remarks>
    public static void JoinByAdoption(
        WorldState world, Figure figure, EntityId houseId, int year)
    {
        if (figure.DynastyId == houseId || !world.Dynasties.Contains(houseId)) return;

        if (world.Dynasties.Contains(figure.DynastyId))
        {
            world.Dynasties[figure.DynastyId].MemberIds.Remove(figure.Id);
            CloseHouseIfLast(world, figure, year);
        }

        Dynasty house = world.Dynasties[houseId];
        figure.DynastyId = houseId;
        house.MemberIds.Add(figure.Id);
        AdoptLine(world, house, figure);
    }

    /// <summary>
    /// Puts a figure on a throne and records it.
    /// </summary>
    /// <param name="claim">
    /// How they came by it, in prose — "by right of birth", "by the election of the realm". The
    /// chronicle is far more readable when a succession says which rule produced it, and it is
    /// the only visible difference between two realms whose laws disagree.
    /// </param>
    public static void Enthrone(
        WorldState world,
        Civilization civilization,
        Culture culture,
        Figure ruler,
        int year,
        string claim)
    {
        // An heir who has been living abroad comes home to take the throne, and their consort comes
        // with them — a court is where the crown is, and leaving the spouse in the realm they were
        // married in would strand the next generation's mother a kingdom away from its nursery.
        //
        // Unless the consort holds a crown of their own: a ruler who does not live in the realm
        // they rule has their death routed to the wrong throne, which empties one realm's seat and
        // freezes the other's for ever. Two sovereigns married to each other simply keep their own
        // courts, and the union between them is Milestone 6's business.
        ruler.CivilizationId = civilization.Id;
        Settle(world, ruler, civilization.CapitalId, ResidenceReason.Accession, year);

        if (world.Figures.Contains(ruler.SpouseId))
        {
            Figure consort = world.Figures[ruler.SpouseId];
            if (!Succession.HoldsAThrone(world, consort))
            {
                consort.CivilizationId = civilization.Id;
                Settle(world, consort, civilization.CapitalId, ResidenceReason.Accession, year);
            }
        }

        EntityId previousHouse = civilization.RulingDynastyId;
        // A throne that may not pass by blood belongs to no family: whoever is chosen brings theirs along,
        // and the house of the first ruler goes on giving the realm its name.
        bool byBlood = previousHouse.IsNone
            || world.History?.Forbids(civilization.Id, Prohibition.Inheritance, year) != true;
        if (byBlood && !ruler.DynastyId.IsNone && previousHouse != ruler.DynastyId)
        {
            civilization.RulingDynastyId = ruler.DynastyId;

            if (!previousHouse.IsNone)
            {
                world.Chronicle.Record(
                    year, EventKind.DynastyAscended, ruler.DynastyId, obj: civilization.Id,
                    extra: new[] { ruler.Id });
            }
        }

        Number(world, civilization, ruler);

        // A crown supersedes whatever lesser office its holder was in. A governor who inherits
        // does not go on governing his town from the capital, a marshal who is crowned hands
        // the army to somebody else, and a regent who takes a throne of their own — especially
        // a foreign one — cannot keep governing a child in the realm they just left. Leaving
        // any of them open would have one person holding two posts the appointment system
        // would then decline to refill, and an office whose realm no longer matches its holder.
        ruler.EndOffice(OfficeKind.Marshal, year);
        ruler.EndOffice(OfficeKind.Governor, year);
        ruler.EndOffice(OfficeKind.Consort, year);
        ruler.EndOffice(OfficeKind.HighPriest, year);

        if (ruler.Holds(OfficeKind.Regent))
        {
            foreach (Civilization realm in world.Civilizations)
            {
                if (realm.RegentId != ruler.Id) continue;

                realm.RegentId = EntityId.None;
                break;
            }

            ruler.EndOffice(OfficeKind.Regent, year);
        }

        ruler.Offices.Add(
            new OfficeHolding(OfficeKind.Ruler, culture.RulerTitle, civilization.Id, year, null)
            {
                Claim = claim,
            });

        civilization.CurrentRulerId = ruler.Id;
        civilization.HeirId = EntityId.None;
        civilization.RulerSinceYear = year;
        civilization.RulerIds.Add(ruler.Id);

        Campaigns.NoteRuler(world, ruler, civilization, year);

        if (world.Dynasties.Contains(ruler.DynastyId))
        {
            world.Dynasties[ruler.DynastyId].RulerIds.Add(ruler.Id);
        }

        var data = Chronicle.Data(
            ("title", culture.RulerTitle),
            ("claim", claim),
            ("age", ruler.AgeIn(year).ToString(CultureInfo.InvariantCulture)));
        if (string.Equals(claim, "by the election of the realm", StringComparison.Ordinal))
        {
            data[Narration.VoiceDataKey] = "elective";
        }

        world.Chronicle.Record(
            year,
            EventKind.RulerCrowned,
            ruler.Id,
            obj: civilization.Id,
            location: civilization.CapitalId,
            extra: ruler.DynastyId.IsNone ? null : new[] { ruler.DynastyId },
            data: data);

        Occupations.Sync(world, ruler, year);
    }

    /// <summary>
    /// Gives a new ruler their regnal number, and the first of their name theirs.
    /// </summary>
    /// <remarks>
    /// Called before the ruler joins <see cref="Civilization.RulerIds"/>, so the list it counts is
    /// exactly their predecessors. Distinct figures rather than list entries, since an elective
    /// realm can return the same person to office and they keep the number they already had.
    /// </remarks>
    private static void Number(WorldState world, Civilization civilization, Figure ruler)
    {
        if (ruler.RegnalNumber > 0) return;

        Figure? first = null;
        var counted = new List<EntityId>();

        foreach (EntityId id in civilization.RulerIds)
        {
            Figure past = world.Figures[id];

            if (past.Id == ruler.Id || counted.Contains(past.Id)) continue;
            if (!string.Equals(past.Name, ruler.Name, StringComparison.Ordinal)) continue;

            first ??= past;
            counted.Add(past.Id);
        }

        if (counted.Count == 0) return;

        // The first of a name becomes "the First" only once there is a second.
        if (first!.RegnalNumber == 0)
        {
            string was = first.FullName;
            first.RegnalNumber = 1;
            Restyle(world, first, was);
        }

        string bare = ruler.FullName;
        ruler.RegnalNumber = counted.Count + 1;
        Restyle(world, ruler, bare);
    }

    /// <summary>
    /// Brings names already written into the chronicle into line with a numeral given after the
    /// fact.
    /// </summary>
    /// <remarks>
    /// <para><b>The cost of retroactive numbering, which nothing was paying.</b> A numeral is
    /// assigned when the second of a name is crowned, and it changes what the first of them has
    /// been called since their birth — which is supposed to cost nothing, "because events carry
    /// ids and resolve names when they are rendered". Most of the chronicle does exactly that. The
    /// exception is <see cref="WorldState.NamePerson"/>, which writes a name into an event's data
    /// for the handful of templates that need to speak about somebody occupying no slot: a battle's
    /// captain, a war's declaring ruler, the hand a court named in a murder. Those strings were
    /// written before the numeral existed and stayed that way, so a chronicle could name a suspect
    /// who, by the end of the run, was not a person of that name any more.</para>
    ///
    /// <para><b>Only events that already reference them</b>, and only where no other person the
    /// same event references is currently going by the old name. Two people of one name in one
    /// event is the single case where a bare string cannot say which is meant, and rewriting on a
    /// guess would turn a stale name into a wrong one.</para>
    /// </remarks>
    internal static void Restyle(WorldState world, Figure figure, string was)
    {
        string now = figure.FullName;
        if (string.Equals(was, now, StringComparison.Ordinal)) return;

        foreach (HistoryEvent entry in world.Chronicle.Events)
        {
            if (entry.Data is null || entry.Data.Count == 0) continue;
            if (!References(entry, figure.Id)) continue;
            if (Ambiguous(world, entry, figure.Id, was)) continue;

            foreach (string key in entry.Data.Keys)
            {
                if (string.Equals(entry.Data[key], was, StringComparison.Ordinal))
                {
                    entry.Data[key] = now;
                }
            }
        }
    }

    private static bool References(HistoryEvent entry, EntityId figureId)
    {
        if (entry.Subject == figureId || entry.Object == figureId) return true;
        if (entry.Extra is null) return false;

        foreach (EntityId id in entry.Extra)
        {
            if (id == figureId) return true;
        }

        return false;
    }

    /// <summary>Whether somebody else this event names is also going by the old style.</summary>
    private static bool Ambiguous(
        WorldState world, HistoryEvent entry, EntityId figureId, string was)
    {
        if (Styled(world, entry.Subject, figureId, was)) return true;
        if (Styled(world, entry.Object, figureId, was)) return true;
        if (entry.Extra is null) return false;

        foreach (EntityId id in entry.Extra)
        {
            if (Styled(world, id, figureId, was)) return true;
        }

        return false;
    }

    private static bool Styled(WorldState world, EntityId id, EntityId figureId, string was) =>
        id != figureId
        && id.Kind == EntityKind.Figure
        && world.Figures.Contains(id)
        && string.Equals(world.Figures[id].FullName, was, StringComparison.Ordinal);

    /// <summary>
    /// Ends a life: closes the title, widows the spouse, and records the death.
    /// </summary>
    /// <remarks>
    /// Vacating <see cref="Civilization.CurrentRulerId"/> here rather than leaving it to the
    /// succession system means a throne is empty the instant its holder dies, whatever order the
    /// systems happen to run in.
    /// </remarks>
    /// <param name="extra">
    /// Further entities to index the death under, besides the house and immediate family.
    /// Political murders pass a named suspect and any wider concern so the event appears on their
    /// pages; ordinary deaths need no caller-supplied additions.
    /// </param>
    /// <param name="data">
    /// Further display facts merged onto the obituary — a named suspect, a particular form.
    /// The age, cause and office are always written here and win if the caller repeats them.
    /// </param>
    /// <summary>
    /// Moves a recorded person's home, and writes it down.
    /// </summary>
    /// <remarks>
    /// <para>The only thing in the engine that may change where somebody lives. Residence was a
    /// single assignable field with no history, changed in six places that each knew why and none
    /// of which recorded it; the export then carried the final value alone, so a life page could
    /// show a trade taken at one town, a marriage at a second and a siege endured at a third with
    /// nothing to join them up. Routing every site through one helper is what makes "where did this
    /// person live in year N" answerable from the export.</para>
    ///
    /// <para><b>The household moves with the person, in one place.</b> A governor recalled to court
    /// does not leave his wife and children in a provincial town to be counted among its casualties,
    /// and that rule previously existed in one caller and was missing from the others. Only those
    /// who actually shared the old address come along — a grown child who has married out has an
    /// address of their own and keeps it, and a grown child who has instead built a trade of their
    /// own MAY keep it too: see <c>IsEstablishedAdult</c> and <c>ChildStaysBehind</c> below. A
    /// spouse always follows; an unmarried, unposted, unestablished child always follows; an
    /// established one is a coin the child gets to call.</para>
    /// </remarks>
    /// <returns>Whether the person actually moved.</returns>
    public static bool Settle(
        WorldState world,
        Figure figure,
        EntityId to,
        ResidenceReason reason,
        int year,
        bool withHousehold = false)
    {
        if (!world.Settlements.Contains(to)) return false;
        if (figure.ResidenceSettlementId == to) return false;

        // Resolved rather than raw. A spouse who married into this household was settled at the
        // address `ResidenceOf` reported at the time, which is not always the field's raw value —
        // so comparing raw fields would leave exactly those households behind.
        EntityId was = world.ResidenceOf(figure);
        figure.ResidenceSettlementId = to;
        figure.Residences.Add(new Residence(to, year, reason));

        if (figure.IsAlive)
        {
            world.Chronicle.Record(
                year,
                EventKind.FigureMoved,
                figure.Id,
                location: to,
                data: Chronicle.Data(("cause", ReasonLabel(reason))),

                // Never on the spine. The issue proposed Notable where an office or a throne
                // caused the move, and the measurement it asked for refused it: postings and
                // recalls alone put 744 removals into a 16,430-event timeline, 4.5% of the whole
                // history. They are also redundant there — the office grant, the recall and the
                // accession are each already on the spine and each already say where the person
                // went. A removal is what makes the life page answerable, not what makes the news.
                significance: Significance.Routine);
        }

        if (!withHousehold) return true;

        // The household follows on the same reason, but never on the spine: the governor going out
        // to his province is the event, and his wife going with him is a detail of it.
        if (world.Figures.Contains(figure.SpouseId))
        {
            Figure spouse = world.Figures[figure.SpouseId];
            if (spouse.IsAlive && world.ResidenceOf(spouse) == was && !PostedElsewhere(spouse, to))
            {
                Settle(world, spouse, to, ResidenceReason.Household, year);
            }
        }

        foreach (EntityId childId in figure.ChildIds)
        {
            if (!world.Figures.Contains(childId)) continue;

            Figure child = world.Figures[childId];
            if (!child.IsAlive || world.ResidenceOf(child) != was) continue;

            // A child who has married has a household of their own and keeps its address.
            // Dragging them along splits the household they founded: they arrive at the
            // province and their own spouse stays behind, which is the exact failure this
            // rule exists to prevent, one generation down.
            if (!child.SpouseId.IsNone) continue;

            // Nor does a child who governs a town of their own go and live in their father's.
            if (PostedElsewhere(child, to)) continue;

            // A grown child with a trade of their own MAY go, but is no longer swept along as a
            // certainty. A married-out child already keeps their own address above because they
            // have joined another household; an established one has not joined anyone else's, but
            // has still built a life apart from their parent's — an apprenticeship finished, a
            // guild bench, a place in the town's own affairs — and a father posted to a distant
            // province does not necessarily uproot a son who has become, in his own right, a
            // mason of that town. The town being abandoned under everyone's feet is the one
            // exception: there is no "stay behind" version of a place that no longer exists, so
            // flight always takes the whole household regardless of what anyone has built there.
            if (reason != ResidenceReason.Flight
                && IsEstablishedAdult(child, year)
                && ChildStaysBehind(world, child, year))
            {
                continue;
            }

            Settle(world, child, to, ResidenceReason.Household, year);
        }

        return true;
    }

    /// <summary>
    /// Whether a child has come of age and built a trade of their own, rather than still being
    /// carried on their parent's account.
    /// </summary>
    /// <remarks>
    /// Reuses <see cref="Succession.MajorityAge"/> rather than a new constant, because that is
    /// already the engine's one answer to "is this person an adult" everywhere else a figure's
    /// independence matters — a second age threshold here would just be an invitation for the two
    /// to drift apart later. "Established" asks for an occupation and not merely an age, because
    /// <see cref="Occupations.Ensure"/> gives nearly everyone a career within a year of majority
    /// regardless of whether they have actually settled into it; a child of majority age is only
    /// treated as somebody with a life of their own once that career shows up on the record, which
    /// keeps a household intact for the narrow window between coming of age and taking a trade.
    /// </remarks>
    private static bool IsEstablishedAdult(Figure child, int year) =>
        child.AgeIn(year) >= Succession.MajorityAge && child.Occupation != Occupation.None;

    /// <summary>
    /// Whether an established adult child, free to go either way, chooses to stay put.
    /// </summary>
    /// <remarks>
    /// <para>Forked on the child's own id and the year, following the idiom
    /// <see cref="Undertakings"/> already uses for a person's own choices, so the same family
    /// moving in two different years — or two different families moving in the same year — never
    /// share a draw and never depend on how many other households happened to move first.</para>
    ///
    /// <para>A flat 55% chance of staying: close enough to a coin flip that most established
    /// children still follow their parents, the way most families in fact travel together, but
    /// tipped slightly toward staying because the whole point of this rule is that a trade is a
    /// real anchor, not a coin flip against no anchor at all. A craftsman actually practising a
    /// craft — <see cref="Figure.Craft"/> set, not merely an occupation on paper — leans further
    /// still, to 70%: a guild bench and standing among a town's other craftsmen is a harder thing
    /// to walk away from than an office-derived occupation like Court or Official, which describes
    /// what somebody does more than where they belong.</para>
    /// </remarks>
    private static bool ChildStaysBehind(WorldState world, Figure child, int year)
    {
        double stayChance = child.Craft != Craft.None ? 0.70 : 0.55;
        IRng rng = world.Root
            .Fork("residence.stay", child.Id.ToDiscriminator())
            .Fork("year", year);
        return rng.Chance(stayChance);
    }

    /// <summary>
    /// Whether this household member has a posting of their own that this move would break.
    /// </summary>
    /// <remarks>
    /// The same argument the married-child rule above makes, for the other household an office can
    /// give somebody. A court can post a father to one town in the same decade it posts his
    /// unmarried son to another, and without this the son goes along with him — after which the
    /// engine holds a governor who lives somewhere he does not govern, which is neither true nor
    /// something any later system can repair, since it has no record that he was ever moved
    /// wrongly. Rare, and pre-existing: it needs two governorships inside one household.
    /// </remarks>
    private static bool PostedElsewhere(Figure member, EntityId to)
    {
        OfficeHolding? posting = member.OpenOffice(OfficeKind.Governor);
        return posting is not null && posting.ScopeId != to;
    }

    private static string ReasonLabel(ResidenceReason reason) => reason switch
    {
        ResidenceReason.Birth => "born there",
        ResidenceReason.Marriage => "on marrying",
        ResidenceReason.Posting => "to take up the governorship",
        ResidenceReason.Recall => "recalled to court",
        ResidenceReason.Accession => "on taking the throne",
        ResidenceReason.Regency => "to govern for the heir",
        ResidenceReason.Flight => "after the town was abandoned",
        ResidenceReason.Settled => "having stayed on after a journey",
        ResidenceReason.Household => "with the household",
        _ => "after the realm changed hands",
    };

    public static void Die(
        WorldState world,
        Figure figure,
        int year,
        DeathCause cause,
        string? detail = null,
        IReadOnlyList<EntityId>? extra = null,
        DetMap<string, string>? data = null)
    {
        // Nobody is left to mourn, to inherit or to earn a byname from this one, and nothing is held back.
        bool last = cause == DeathCause.WorldEnded;
        if (!last && world.History?.Spares(figure, year) == true) return;

        // Read while the marriage still exists. Death clears the live spouse link below, but the
        // relationships and memories it leaves behind are permanent parts of the survivors.
        List<Figure> bereaved = Succession.ImmediateFamily(world, figure);
        Undertakings.EndAtDeath(world, figure, year);
        Disputes.EndAtDeath(world, figure, year);
        Conspiracies.EndAtDeath(world, figure, year);
        Affinities.EndAtDeath(world, figure, year);

        figure.DeathYear = year;
        figure.DeathCause = cause;
        figure.DeathDetail = detail;

        // Asked before the offices are closed, because closing them is what death does to them and
        // the question is what this person was when it happened. Someone who governed a province
        // thirty years ago and died in bed a private citizen is a vital record; the marshal who
        // died in office left a vacancy, which is the next thing the chronicle has to explain.
        bool inPower = HeldPower(figure);
        string? style = inPower ? StyleOf(world, figure) : null;

        figure.EndAllOffices(year);
        Occupations.Sync(world, figure, year, died: true);

        EntityId survivingSpouse = EntityId.None;
        if (world.Figures.Contains(figure.SpouseId))
        {
            Figure spouse = world.Figures[figure.SpouseId];
            if (spouse.IsAlive) survivingSpouse = spouse.Id;

            spouse.SpouseId = EntityId.None;
            figure.SpouseId = EntityId.None;
        }

        if (world.Civilizations.Contains(figure.CivilizationId))
        {
            Civilization civilization = world.Civilizations[figure.CivilizationId];

            if (civilization.CurrentRulerId == figure.Id) civilization.CurrentRulerId = EntityId.None;
            if (civilization.RegentId == figure.Id) civilization.RegentId = EntityId.None;
        }

        // The realm slot is not narrated; it decides whose page the death lands on. Only those who
        // governed get it, because with dynasties the overwhelming majority of deaths are infants,
        // and indexing every one against the realm buries three centuries of its actual history
        // under its nurseries. A child's death belongs to their house's page and their own.
        bool governed = figure.Offices.Count > 0;
        EntityId realm = governed ? figure.CivilizationId : EntityId.None;

        int age = figure.AgeIn(year);
        var obituary = Chronicle.Data(
            ("age", age.ToString(CultureInfo.InvariantCulture)),
            ("aged", Ailments.AgePhrase(age)),
            ("cause", cause == DeathCause.Execution ? CauseLabel(cause) : detail ?? CauseLabel(cause)),
            ("familyVerb", FamilyDeathVerb(cause)));

        if (last) obituary[Narration.VoiceDataKey] = "ended";

        // An execution's detail is why, not what of: "for the death of Drusius". Put in the cause
        // slot it read "died at the age of 41, of for the death of Drusius". The reason keeps its
        // own key and the voice picks a line that says what a realm did, rather than what a body
        // succumbed to.
        if (cause == DeathCause.Execution)
        {
            obituary[Narration.VoiceDataKey] = "executed";
            if (detail is not null) obituary["reason"] = detail;
        }

        // What they were when they died, so that the deaths kept in the chronicle explain
        // themselves. "Thorgill died at the age of 78" is a line a reader skips; "Thorgill,
        // Warden of Karay, died at the age of 78" is the line before the one appointing his
        // successor, and the two now read as the sequence they always were.
        if (style is not null) obituary["office"] = style;

        if (data is not null)
        {
            foreach (KeyValuePair<string, string> pair in data)
            {
                if (!obituary.ContainsKey(pair.Key)) obituary[pair.Key] = pair.Value;
            }
        }

        bool notable = inPower || IsExceptional(cause);

        world.Chronicle.Record(
            year,
            EventKind.FigureDied,
            figure.Id,
            obj: realm,
            extra: IndexedOn(figure, survivingSpouse, bereaved, extra),
            data: obituary,
            significance: notable ? Significance.Notable : Significance.Routine);

        if (last) return;

        // Who was at the bedside, written after the death and read by nothing (#274).
        Apothecaries.AtDeathbed(world, figure, year, cause, notable);

        Epithets.Consider(world, figure, year);

        LifeStories.Bereave(world, figure, bereaved, year, cause);
        Upbringings.OnDeath(world, figure, year);

        CloseHouseIfLast(world, figure, year);
    }

    /// <summary>
    /// The house first, then the surviving household and whoever else the death concerns, with
    /// none repeated. This is the chronology half of salient bereavement: a memory of a parent's
    /// death must lead to the death on the survivor's page rather than point at a fact hidden on
    /// somebody else's.
    /// </summary>
    private static EntityId[]? IndexedOn(
        Figure figure,
        EntityId survivingSpouse,
        IReadOnlyList<Figure> bereaved,
        IReadOnlyList<EntityId>? extra)
    {
        if (figure.DynastyId.IsNone
            && survivingSpouse.IsNone
            && bereaved.Count == 0
            && (extra is null || extra.Count == 0))
        {
            return null;
        }

        var ids = new List<EntityId>(2 + bereaved.Count + (extra?.Count ?? 0));

        void Add(EntityId id)
        {
            if (id.IsNone || id == figure.Id) return;

            for (int i = 0; i < ids.Count; i++)
            {
                if (ids[i] == id) return;
            }

            ids.Add(id);
        }

        Add(figure.DynastyId);
        Add(survivingSpouse);

        for (int i = 0; i < bereaved.Count; i++) Add(bereaved[i].Id);

        if (extra is not null)
        {
            for (int i = 0; i < extra.Count; i++) Add(extra[i]);
        }

        return ids.Count == 0 ? null : ids.ToArray();
    }

    /// <summary>The verb a relative's page puts before <c>", of {cause}"</c>.</summary>
    /// <remarks>
    /// "Slain" only where the cause names the hand or the weapon ("was slain, of a knife in the
    /// dark"). A soldier's or a duellist's cause already says how — "wounds taken at the Siege of
    /// Przeg" — and "was slain, of wounds taken…" says it twice and badly.
    /// </remarks>
    private static string FamilyDeathVerb(DeathCause cause) => cause switch
    {
        DeathCause.Assassination or DeathCause.Execution or DeathCause.Poisoning => "was slain",
        _ => "died",
    };

    /// <summary>
    /// Ends a house when the person just buried was the last of its blood.
    /// </summary>
    /// <remarks>
    /// Detected here, at the death, rather than when a throne next falls vacant. A house that has
    /// already lost power is never asked for an heir again, so leaving the check to succession
    /// means the ones that fade quietly — much the commonest way a family ends — are never recorded
    /// as having ended at all, and the export carries houses that are extinct in fact and
    /// standing in the data.
    /// </remarks>
    private static void CloseHouseIfLast(WorldState world, Figure figure, int year)
    {
        if (!world.Dynasties.Contains(figure.DynastyId)) return;

        Dynasty house = world.Dynasties[figure.DynastyId];
        if (house.IsExtinct) return;

        foreach (EntityId id in house.MemberIds)
        {
            if (world.Figures[id].IsAlive) return;
        }

        house.EndedYear = year;

        // A house that fell in its founding year has no span worth stating, and the template would
        // otherwise render "died out after 0 years".
        int span = year - house.FoundedYear;
        var data = Chronicle.Data(
            ("rulers", house.RulerIds.Count.ToString(CultureInfo.InvariantCulture)));

        if (span > 0) data["years"] = Chronicle.Years(span);

        world.Chronicle.Record(
            year, EventKind.DynastyEnded, house.Id, obj: figure.CivilizationId, data: data);
    }

    /// <summary>
    /// How a sitting officer is styled: "Warden of Karay", "Archon of Calatates".
    /// </summary>
    /// <remarks>
    /// Composed against the office's scope where it has one and its realm where it does not, which
    /// is the same distinction <see cref="Offices"/> draws when it grants the thing — a governorship
    /// is over a town, a marshalcy is over a realm. Returns null rather than a bare title for an
    /// office whose scope has since been destroyed, because "Warden of" is worse than nothing.
    /// </remarks>
    private static string? StyleOf(WorldState world, Figure figure)
    {
        for (int i = 0; i < figure.Offices.Count; i++)
        {
            OfficeHolding held = figure.Offices[i];
            if (held.ToYear is not null || held.Kind == OfficeKind.Consort) continue;

            EntityId over = held.ScopeId.IsNone ? held.CivilizationId : held.ScopeId;
            if (over.IsNone) return null;

            string name = world.NameOf(over);
            return string.IsNullOrEmpty(name) ? null : held.Title + " of " + name;
        }

        return null;
    }

    /// <summary>
    /// Whether a figure holds an office that governs something, right now.
    /// </summary>
    /// <remarks>
    /// <para>Consort is excluded, and that exclusion is the whole reason this is not simply
    /// <see cref="Figure.CurrentOffice"/>. A consort holds a title rather than a power: they are
    /// made one by a wedding that the chronicle has already recorded, they decide nothing, and
    /// counting them makes every royal marriage promote a second household's worth of births,
    /// deaths and matches into the narrative. Every other office is someone a ruler had to choose
    /// and whose vacancy the realm has to fill.</para>
    ///
    /// <para>Used for significance only. Nothing about the simulation reads it, and the realm slot
    /// on a death deliberately asks the wider question — whether they ever governed — because that
    /// one decides which page the record files under rather than whether it is history.</para>
    /// </remarks>
    public static bool HeldPower(Figure figure)
    {
        for (int i = 0; i < figure.Offices.Count; i++)
        {
            if (figure.Offices[i].ToYear is null && figure.Offices[i].Kind != OfficeKind.Consort)
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>
    /// Whether a death is history rather than a vital record, on cause alone.
    /// </summary>
    /// <remarks>
    /// <para>Age and illness carry off the overwhelming majority of everyone and say nothing about
    /// the world: the figure's own record already holds the year and the cause, so the chronicle
    /// line is a duplicate. Everything else here is either violence or misfortune specific enough
    /// to be worth a line — an assassination, an execution, a death in childbed, a named pestilence
    /// reaching a named person.</para>
    ///
    /// <para>Deliberately not a judgement about who died. A ruler's death in bed is notable because
    /// they held office, which <see cref="Die"/> checks separately; a cadet's death by assassin is
    /// notable because someone killed them. Both tests are needed and neither subsumes the other.</para>
    /// </remarks>
    private static bool IsExceptional(DeathCause cause) =>
        cause is not (DeathCause.OldAge or DeathCause.Illness or DeathCause.Unknown);

    public static string CauseLabel(DeathCause cause) => cause switch
    {
        DeathCause.OldAge => "old age",
        DeathCause.Illness => "illness",
        DeathCause.Battle => "wounds taken in battle",
        DeathCause.Assassination => "assassination",
        DeathCause.Accident => "misadventure",
        DeathCause.Execution => "execution",
        DeathCause.Childbirth => "childbed",
        DeathCause.Plague => "plague",
        DeathCause.Disaster => "a disaster",
        DeathCause.Poisoning => "poisoning",
        DeathCause.Duel => "a quarrel settled with steel",
        DeathCause.LostAtSea => "the sea",
        DeathCause.WorldEnded => "the end of the world",
        _ => "unknown causes",
    };
}
