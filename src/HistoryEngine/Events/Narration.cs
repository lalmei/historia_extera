using System.Globalization;
using System.Text;
using HistoryEngine.Core;
using HistoryEngine.Entities;

namespace HistoryEngine.Events;

/// <summary>
/// Prose templates, one per <see cref="EventKind"/>.
/// </summary>
/// <remarks>
/// <para><b>These ship inside the export.</b> That is the point of them. The viewer does not
/// know what a <see cref="EventKind.RulerCrowned"/> is, or that Milestone 6 will add battles
/// — it reads the template table out of the world file, substitutes entity names for slots,
/// and renders. So every event kind added to the engine appears correctly in the viewer with
/// no viewer change, which matters because the alternative is a per-kind switch statement
/// that has to be kept in sync across a language boundary and will not be.</para>
///
/// <para><b>Template syntax</b> — the whole grammar:</para>
/// <list type="bullet">
///   <item><description><c>{subject}</c>, <c>{object}</c>, <c>{location}</c> — resolve to
///   entity names, and become cross-links in the viewer.</description></item>
///   <item><description><c>{data:key}</c> — a string from <see cref="HistoryEvent.Data"/>,
///   rendered as plain text.</description></item>
///   <item><description><c>{extra:kind}</c> — the first entity of that kind among the event's
///   <see cref="HistoryEvent.Extra"/> ids, by its short prefix (<c>hol</c>, <c>rel</c>,
///   <c>civ</c>, …), and a cross-link like the named slots. Absent when the event carries none
///   of that kind, which is what lets one template carry several mutually exclusive clauses: a
///   journey's reason is a holy site, a faith or a realm depending on why it was made, and only
///   the segment whose kind is actually present survives.</description></item>
///   <item><description><c>{self}</c> — the figure whose page is being read. <c>{other}</c> is
///   the other figure among subject and object.</description></item>
///   <item><description><c>{as:key}</c> / <c>{not:key}</c> — succeed (as empty text) when a
///   named actor in data is, or is not, the figure being read. <c>{self:subject}</c> and
///   the same for object, location and extra test the slots themselves.</description></item>
///   <item><description><c>[ ... ]</c> — an optional segment, dropped in its entirety if any
///   placeholder inside it is unresolvable. Segments nest: an outer role-gate can wrap several
///   independent inner clauses, which is what lets a death drop the office or the fever without
///   duplicating the sentence.</description></item>
///   <item><description><c>{cap}</c> — capitalize the next letter. A leading <c>the</c>/<c>a</c>
///   is also capitalized, so a house line can start <c>{the}{subject}</c>. A dropped prefix
///   still needs <c>{cap}</c> — that is what lets a figure line start <c>was born</c> rather
///   than glue <c>Was</c> onto a role test.</description></item>
///   <item><description><c>{a}</c> / <c>{an}</c> — the indefinite article matching the next word.
///   <c>{the}</c> — <c>the</c>, unless that word is already <c>the</c>, which is how a war named
///   <c>the Vethric Succession</c> and a house named <c>Vethric</c> share one template.</description></item>
///   <item><description><c>{they:slot}</c>, <c>{them:slot}</c>, <c>{their:slot}</c> — a pronoun
///   for the named figure in that slot (<c>subject</c>, <c>object</c>, <c>location</c>,
///   <c>self</c>, <c>other</c>, <c>extra</c>). Absent sex falls back to they/them/their.</description></item>
/// </list>
///
/// <para>A second template per kind, keyed <c>Kind.self</c>, is what a figure's chronicle uses.
/// The world line names realms; the figure line is the same fact told as something they did.
/// Kinds without a <c>.self</c> template keep the world wording. Further keys the engine selected
/// — <c>Kind.elective</c>, <c>Kind.1</c> — are the same fact in another wording. A voice has
/// numbered wordings of its own the same way (<c>Kind.elective.1</c>, <c>Kind.elective.1.self</c>),
/// so a register that covers thousands of events need not say them all in one sentence. The
/// viewer stays kind-blind: it looks the key up, it does not choose it.</para>
///
/// <para>The optional segment is what keeps prose grammatical when slots are absent. A figure
/// born before any settlement exists has no birthplace, and <c>"{subject} was born[ in
/// {location}]."</c> renders as "Aeda was born." rather than "Aeda was born in ." Marking
/// optionality explicitly puts that judgement on the template author, where it belongs —
/// inferring it from comma positions looks like it works until an event has two absent slots
/// in one clause.</para>
/// </remarks>
public static class Narration
{
    /// <summary>
    /// Bumped when the template grammar changes in a way the viewer must match. Exported so a
    /// viewer reading a newer world file can say so instead of rendering it wrongly.
    /// </summary>
    public const int SyntaxVersion = 4;

    /// <summary>Suffix on a world template's key for the wording a figure's page uses.</summary>
    public const string SelfKeySuffix = ".self";

    /// <summary>
    /// Data key naming a factual register — <c>elective</c>, a temple annal, a town hand.
    /// The viewer looks up <c>Kind.{voice}</c>; it does not interpret the word.
    /// </summary>
    public const string VoiceDataKey = "voice";

    /// <summary>
    /// Multiplier shared with the viewer so <c>Kind.1</c> / <c>Kind.2</c> pick the same line.
    /// </summary>
    internal const uint VariantMix = 2654435761u;

    private static readonly DetMap<string, string> TemplatesByKind = BuildTemplates();

    private static DetMap<string, string> BuildTemplates()
    {
        var map = new DetMap<string, string>();

        void Set(EventKind kind, string template) => map[kind.ToString()] = template;

        void SetSelf(EventKind kind, string template) =>
            map[kind.ToString() + SelfKeySuffix] = template;

        void SetAlt(EventKind kind, int n, string template) =>
            map[kind.ToString() + "." + n.ToString(CultureInfo.InvariantCulture)] = template;

        void SetAltSelf(EventKind kind, int n, string template) =>
            map[kind.ToString() + "." + n.ToString(CultureInfo.InvariantCulture) + SelfKeySuffix] = template;

        void SetKeyed(EventKind kind, string key, string template) =>
            map[kind.ToString() + "." + key] = template;

        void SetKeyedSelf(EventKind kind, string key, string template) =>
            map[kind.ToString() + "." + key + SelfKeySuffix] = template;

        // The enum name is retained for old event contracts. This line is the beginning of the
        // human record, not the creation of a planet billions of years after its galaxy.
        Set(EventKind.WorldCreated,
            "Recorded history on {data:designation} began; the world was already "
            + "{data:worldAgeGyr} billion years old.");

        Set(EventKind.CivilizationFounded, "{subject} was founded[, with its seat at {location}].");
        Set(EventKind.CivilizationFell,
            "{subject} came to an end[ after {data:years}][, {data:cause}][ by {object}].");
        Set(EventKind.CapitalMoved, "{subject} moved its seat of government to {location}.");

        SetKeyed(EventKind.SettlementFounded, "inherited", "{subject} entered the record with {data:people} inhabitants under {object}.");
        Set(EventKind.SettlementFounded, "{subject} was founded[ by {object}][, with {data:crafts} among the settlers].");
        // The head count was already on the event and only the sentence left it out. A village
        // of 180 and a city of 4,000 are the same line otherwise. Rounded, as a chronicler rounds.
        Set(EventKind.SettlementPromoted,
            "{subject} grew into {a}{data:tier}[ of some {data:reckoned} souls].");
        SetAlt(EventKind.SettlementPromoted, 1,
            "{subject} had become {a}{data:tier}[, some {data:reckoned} strong].");
        SetAlt(EventKind.SettlementPromoted, 2,
            "{subject} was reckoned {a}{data:tier}[ of about {data:reckoned} souls].");
        Set(EventKind.SettlementDeclined, "{subject} dwindled to {a}{data:tier}.");
        Set(EventKind.SettlementAbandoned,
            "{subject} was abandoned[ after {data:years}][, its people lost to {data:cause}]"
            + "[, {data:resettled} of them moving to {data:refuge}].");
        Set(EventKind.SettlementFortified, "Walls were raised around {subject}[ on the orders of {extra:fig}].");
        Set(EventKind.SettlementSpecialized, "{subject} came to be known for {data:trade}.");
        Set(EventKind.SettlementFamine,
            "{subject} suffered {data:severity}[, losing {data:lost} people].");
        SetAlt(EventKind.SettlementFamine, 1,
            "{data:severity} struck {subject}[, which lost {data:lost} people].");
        SetAlt(EventKind.SettlementFamine, 2,
            "{subject} went hungry — {data:severity}[, losing {data:lost} people].");
        // A learned craft arriving and leaving (#251). The carrier is the object, so the same line
        // reads on the town's page and, through its .self form, on theirs.
        Set(EventKind.PracticeArrived,
            "The {data:craft}'s trade came to {subject}[ with {object}][ from {data:from}][ {data:since}]"
            + "[, the first town of {extra:civ} to know it].");
        Set(EventKind.PracticeLost,
            "{subject} lost the {data:craft}'s trade to {data:cause}[, having held it since {data:since}]"
            + "[, the last town of {extra:civ} to hold it].");
        // The apothecary at the bedside and in the plague year (#274). The company is always
        // named and a person only when the record holds one, so the person is the optional clause.
        Set(EventKind.DeathbedAttended,
            "The apothecaries of {location} attended {subject} at the last[, {object} among them].");
        Set(EventKind.PlagueAttended,
            "The apothecaries of {subject} tended the sick when {the}{data:name} came[, {object} among them].");

        Set(EventKind.FigureBorn,
            "{subject} was born[ to {extra:fig} and {object}][ in {location}].");
        SetAlt(EventKind.FigureBorn, 1,
            "{subject} was born[ in {location}][, a {data:child} of {extra:fig} and {object}].");
        SetAlt(EventKind.FigureBorn, 2,
            "{subject} came into the world[ in {location}][, {data:child} to {extra:fig} and {object}].");
        // {data:aged} is the age said the way a register says it — "in infancy", "as a child of
        // 6", "at the age of 50" — see Ailments.AgePhrase. The bare number stays in {data:age}.
        Set(EventKind.FigureDied,
            "{subject} died[ as {data:office}][ {data:aged}][, of {data:cause}]"
            + "[, and the court named {data:suspect}].");
        SetKeyed(EventKind.FigureDied, "ended",
            "{subject} died in {data:cause}[, as {data:office}][, {data:aged}].");
        SetAlt(EventKind.FigureDied, 1,
            "{subject} breathed {their:subject} last[ as {data:office}][ {data:aged}][, of {data:cause}]"
            + "[, and the court named {data:suspect}].");
        // An execution's data carries why, not what of — see Houses.Die.
        SetKeyed(EventKind.FigureDied, "executed",
            "{subject} was put to death[ as {data:office}][ {data:aged}][, {data:reason}].");
        // The styled name is plain text rather than a slot: the link is already on {subject}, and a
        // second link to the same person in one sentence is noise.
        Set(EventKind.EpithetEarned,
            "{subject} passed into memory as {data:styled}[, {data:reason}].");
        SetAlt(EventKind.EpithetEarned, 1,
            "Later ages called {subject} {data:epithet}[, {data:reason}].");
        SetAlt(EventKind.EpithetEarned, 2,
            "{subject} was remembered as {data:styled}[, {data:reason}].");
        Set(EventKind.RulerCrowned,
            "{subject} became {data:title} of {object}[ at {location}][, {data:claim}].");
        SetKeyed(EventKind.RulerCrowned, "elective",
            "{subject} was chosen as {data:title} of {object}[ at {location}].");
        Set(EventKind.RulerDeposed,
            "{subject} was deposed as {data:title} of {object}[, {data:cause}].");
        Set(EventKind.FigureMarried, "{subject} married {object}[ at {location}].");
        SetAlt(EventKind.FigureMarried, 1,
            "{subject} and {object} were wed[ at {location}].");
        SetKeyed(EventKind.FigureMarried, "courtship",
            "{subject} married {object}, having courted {them:object}[ at {location}].");
        Set(EventKind.RulerTermEnded,
            "{subject} laid down the office of {data:title}[ of {object}][ after {data:years}].");
        Set(EventKind.RegencyBegan,
            "{subject} governed as regent for {object}[, a child of {data:age}].");
        Set(EventKind.RegencyEnded, "{subject} came of age and took {object} in hand.");
        Set(EventKind.SuccessionDisputed,
            "{subject} prevailed over {object} in a disputed succession[ in {location}].");
        Set(EventKind.HeirAdopted, "{subject} adopted {object} as heir[ at {location}].");
        Set(EventKind.RulerAbdicated,
            "{subject} abdicated as {data:title} of {object}[, {data:cause}].");

        Set(EventKind.OfficeGranted,
            "{subject} was made {data:office}[ of {object}][ at {location}][, {data:claim}].");
        SetAlt(EventKind.OfficeGranted, 1,
            "{subject} was named {data:office}[ of {object}][ at {location}][, {data:claim}].");
        SetAlt(EventKind.OfficeGranted, 2,
            "{subject} took up the office of {data:office}[ of {object}][ at {location}][, {data:claim}].");
        // The office is over the town it sits in, so the town is said once — see Offices.Grant.
        SetKeyed(EventKind.OfficeGranted, "seated",
            "{subject} was made {data:office} of {object}[, {data:claim}].");
        SetKeyed(EventKind.OfficeGranted, "seated.1",
            "{subject} was named {data:office} of {object}[, {data:claim}].");
        SetKeyed(EventKind.OfficeGranted, "seated.2",
            "{object} received {subject} as its {data:office}[, {data:claim}].");
        Set(EventKind.OfficeRevoked,
            "{subject} was stripped of the office of {data:office}[ of {object}][, {data:cause}].");
        Set(EventKind.OccupationTaken,
            "{subject} took to {data:occupation}[ at {location}].");
        SetAlt(EventKind.OccupationTaken, 1,
            "{subject} turned to {data:occupation}[ at {location}].");
        // "Bred to" and "put to" say a trade was chosen for a child, so they are their own voice,
        // given only to a career entered young (see Occupations.EnterCareer). In the numbered
        // family above, a hash handed them to a governor of thirty-nine.
        SetKeyed(EventKind.OccupationTaken, "young",
            "{subject} was bred to {data:occupation}[ at {location}].");
        SetKeyed(EventKind.OccupationTaken, "young.1",
            "{subject} was put to {data:occupation}[ at {location}].");
        // Beside the line above it, not instead of it: OccupationTaken fires the same year and
        // says they took to a craft, so this one has to say which without saying "craft" again.
        // The label rather than Crafts.Phrase, because the phrases were written for a person's own
        // prose and one of them refuses this sentence outright — "went to the sea" is a sailor and
        // "went to the forge" is a walk. "Set to the trade of" is the idiom for entering a craft
        // and it takes every one of the twenty-one labels unaltered.
        Set(EventKind.CraftTaken,
            "{subject} was set to the trade of {data:craft}[ in {location}].");
        // "Was made a master mason" — the grade and the trade together, which is the whole reason
        // the stage is recorded. One template for both rungs it is written for: a freedom and an
        // admission are the same sentence with a different word in it, which is how the rolls read.
        Set(EventKind.CraftAdvanced,
            "{subject} was made a {data:grade}[ in {location}][, {data:claim}].");
        // A mason's product is a place (#257): the line is the master's, dated the year the work
        // went up, and names where he was called from when the work sent for him.
        Set(EventKind.WorkRaised,
            "{subject} was a master of the works at {location}[, called from {extra:set}].");
        SetKeyed(EventKind.WorkRaised, "walls",
            "{subject} was master of the works on the walls of {object}[, called from {extra:set}].");
        SetKeyed(EventKind.WorkRaised, "house",
            "{subject} was master of the works on {the}{object}[ at {location}][, called from {extra:set}].");
        Set(EventKind.RankGranted,
            "{subject} was raised to {data:rank}[ in the army of {object}][, {data:claim}].");
        SetAlt(EventKind.RankGranted, 1,
            "{subject} rose to {data:rank}[ in the army of {object}][, {data:claim}].");
        // One template, four errands. The reason a journey was made is a holy site for a pilgrim,
        // a monastery for a scribe fetching copies, a faith for a priest on circuit and a realm
        // for a guest, and a trade route may add the road itself. Each clause is gated on the kind
        // of thing carried; `purpose` supplies any preposition needed by person, faith or site.
        Set(EventKind.JourneyMade,
            "{subject} travelled to {location}[, {data:purpose}]"
            + "[ {the}{extra:hol}][ {the}{extra:rel}][ {extra:civ}]"
            + "[ along {the}{extra:rte}].");
        SetAlt(EventKind.JourneyMade, 1,
            "{subject} journeyed to {location}[, {data:purpose}]"
            + "[ {the}{extra:hol}][ {the}{extra:rel}][ {extra:civ}]"
            + "[ along {the}{extra:rte}].");
        SetAlt(EventKind.JourneyMade, 2,
            "{subject} made the journey to {location}[, {data:purpose}]"
            + "[ {the}{extra:hol}][ {the}{extra:rel}][ {extra:civ}]"
            + "[ along {the}{extra:rte}].");
        SetKeyed(EventKind.JourneyMade, "campaign",
            "{subject} marched to {location} with the host.");
        // A sailor's season (#260). He is hired onto a passage, not travelling on an errand.
        SetKeyed(EventKind.JourneyMade, "voyage",
            "{subject} shipped out for {location}[ along {the}{extra:rte}].");
        SetKeyed(EventKind.JourneyMade, "voyage.1",
            "{subject} sailed to {location} and back[ along {the}{extra:rte}].");
        // A master called to a built work (#257): the work sent for him.
        SetKeyed(EventKind.JourneyMade, "works",
            "{subject} was called to the works at {location}[ on {the}{extra:hol}].");

        // The legs of a search (#229). What was learned is a step of the goal; the line says who was
        // asked, what was read and where somebody dug.
        SetKeyed(EventKind.JourneyMade, "questask",
            "{subject} went to {location} to ask[ {extra:fig}] about {object}.");
        SetKeyed(EventKind.JourneyMade, "questread",
            "{subject} went to {location} to read about {object}[ in {extra:art}].");
        SetKeyed(EventKind.JourneyMade, "questgo",
            "{subject} followed the trail of {object} to {location}.");
        SetKeyed(EventKind.JourneyMade, "questsearch",
            "{subject} searched for {object} at {location}.");

        // The legs that open or close an undertaking say so themselves, and the undertaking
        // writes no line of its own for them — see Undertakings.JourneyVoice. One family per
        // errand, because a pilgrim keeps a vow, a merchant settles a trade and an envoy concludes
        // an embassy, and none of them should have to name the errand twice to say which.
        SetKeyed(EventKind.JourneyMade, "pilgrimage",
            "{subject} made the pilgrimage to {location}[ and prayed at {the}{extra:hol}].");
        SetKeyed(EventKind.JourneyMade, "pilgrimage.1",
            "{subject} went as a pilgrim to {location}[, to pray at {the}{extra:hol}].");
        SetKeyed(EventKind.JourneyMade, "pilgrimage.2",
            "{subject} kept a vow of pilgrimage[ to {the}{extra:hol}] at {location}.");
        SetKeyed(EventKind.JourneyMade, "pilgrimageopen",
            "{subject} set out on pilgrimage to {location}[, bound for {the}{extra:hol}].");
        SetKeyed(EventKind.JourneyMade, "pilgrimageclose",
            "{subject} made the pilgrimage to {location}[ and prayed at {the}{extra:hol}], "
            + "keeping {their:subject} vow[ after {data:years}].");
        SetKeyed(EventKind.JourneyMade, "pilgrimageclose.1",
            "{subject} came at last as a pilgrim to {location}[, to pray at {the}{extra:hol}]"
            + ", and so kept {their:subject} vow.");
        SetKeyed(EventKind.JourneyMade, "tradeopen",
            "{subject} went to {location} to open a lasting trade[ along {the}{extra:rte}].");
        SetKeyed(EventKind.JourneyMade, "tradeopen.1",
            "{subject} first carried goods to {location}[ along {the}{extra:rte}], "
            + "meaning to make a lasting trade of it.");
        SetKeyed(EventKind.JourneyMade, "tradeclose",
            "{subject} travelled once more to {location}[ along {the}{extra:rte}], "
            + "and the trade was made a lasting one[ after {data:years}].");
        SetKeyed(EventKind.JourneyMade, "tradeclose.1",
            "{subject} settled a lasting trade with {location}[ after {data:years}] of journeys"
            + "[ along {the}{extra:rte}].");
        SetKeyed(EventKind.JourneyMade, "missionopen",
            "{subject} began a missionary circuit through {location}[, {data:purpose}]"
            + "[ {the}{extra:hol}][ {the}{extra:rel}].");
        SetKeyed(EventKind.JourneyMade, "missionopen.1",
            "{subject} went out to {location}[, {data:purpose}][ {the}{extra:hol}][ {the}{extra:rel}]"
            + ", the first stop on a missionary circuit.");
        SetKeyed(EventKind.JourneyMade, "missionclose",
            "{subject} travelled to {location}[, {data:purpose}][ {the}{extra:hol}][ {the}{extra:rel}]"
            + ", and so completed {their:subject} missionary circuit[ after {data:years}].");
        SetKeyed(EventKind.JourneyMade, "embassyopen",
            "{subject} went to {location} on an embassy[ to {extra:civ}].");
        SetKeyed(EventKind.JourneyMade, "embassyopen.1",
            "{subject} was received at {location}[ as envoy to {extra:civ}].");
        SetKeyed(EventKind.JourneyMade, "embassyclose",
            "{subject} went again to {location}[ as a guest of {extra:civ}], "
            + "and so concluded {their:subject} embassy[ after {data:years}].");
        SetKeyed(EventKind.JourneyMade, "embassyclose.1",
            "{subject} concluded {their:subject} embassy[ to {extra:civ}] at {location}"
            + "[ after {data:years}].");

        Set(EventKind.JourneyWaylaid,
            "{subject} came to grief[ on the way to {location}][, {data:cause}].");
        SetAlt(EventKind.JourneyWaylaid, 1,
            "Misfortune met {subject}[ on the road to {location}][, {data:cause}].");
        Set(EventKind.FigureWounded,
            "{subject} was {data:severity} wounded at {the}{object}[, {data:injury}].");
        Set(EventKind.UndertakingStarted,
            "{subject} undertook {data:objective}[, bound for {location}].");
        // A pilgrimage, a trade venture, a missionary circuit and an embassy all name their
        // destination inside the objective itself (see Undertakings.Objective and the bereavement
        // vow in ConsiderBereavementVow, which follows the same convention) — the figure page
        // prints that string on its own with no separate {location} link, so the place has to
        // live there. Repeating it in {location} here is what produced "undertook an embassy to
        // Shche, bound for Shche": the same town named twice in one sentence. The plain line
        // above still serves the one undertaking whose objective names a person rather than a
        // place — a sworn revenge — where {location} is the only place the battlefield is said.
        // Since journeys say their own openings, the one journey-kind undertaking that still
        // starts on a line of its own is a vow made at a graveside — see ConsiderBereavementVow.
        SetKeyed(EventKind.UndertakingStarted, "journey", "{subject} vowed {data:objective}.");
        SetKeyed(EventKind.UndertakingStarted, "journey.1", "{subject} swore to make {data:objective}.");
        SetKeyed(EventKind.UndertakingStarted, "revenge",
            "{subject} swore {data:objective}[ after the defeat at {location}].");
        Set(EventKind.UndertakingCompleted,
            "{subject} completed {data:objective}[ at {location}][, after {data:years}].");
        SetKeyed(EventKind.UndertakingCompleted, "journey",
            "{subject} completed {data:objective}[, after {data:years}].");
        SetKeyed(EventKind.UndertakingCompleted, "revenge",
            "{subject} had {data:objective}[ at {location}][, after {data:years}].");
        SetKeyed(EventKind.UndertakingCompleted, "revenge.1",
            "{subject} took {data:objective}[ at {location}][, after {data:years}].");
        // Framed on "because", the frame the figure page already used, so every cause is written
        // once as a clause that reads after it.
        Set(EventKind.UndertakingFailed,
            "{subject} could not complete {data:objective}[ at {location}][, because {data:cause}].");
        SetAlt(EventKind.UndertakingFailed, 1,
            "{subject} never completed {data:objective}[ at {location}][, because {data:cause}].");
        SetKeyed(EventKind.UndertakingFailed, "journey",
            "{subject} could not complete {data:objective}[, because {data:cause}].");
        SetKeyed(EventKind.UndertakingFailed, "journey.1",
            "{subject} never completed {data:objective}[, because {data:cause}].");
        SetKeyed(EventKind.UndertakingFailed, "revenge",
            "{subject} was denied {data:objective}[ at {location}][, because {data:cause}].");
        // Work at a bench or a desk. The thing is said by its objective and the person by a link, so
        // the line that ends it can lead to what was made.
        SetKeyed(EventKind.UndertakingStarted, "work",
            "{subject} began {data:objective}[ at {location}][, ordered by {object}].");
        SetKeyed(EventKind.UndertakingStarted, "book",
            "{subject} began to write {data:objective}[, {object},][ at {location}].");
        SetKeyed(EventKind.UndertakingCompleted, "work",
            "{subject} finished {data:objective}[ at {location}][, after {data:years}][: {extra:art}].");
        SetKeyed(EventKind.UndertakingCompleted, "book",
            "{subject} finished {data:objective}[, {object},][ at {location}][, after {data:years}][: {extra:art}].");
        SetKeyed(EventKind.UndertakingFailed, "work",
            "{subject} never finished {data:objective}[ at {location}][, because {data:cause}].");
        SetKeyed(EventKind.UndertakingFailed, "book",
            "{subject} never finished {data:objective}[, {object}][, because {data:cause}].");
        // The one who brings it back is named by the line about the thing.
        SetKeyed(EventKind.UndertakingStarted, "quest",
            "{subject} set out to find {object}[, last heard of at {location}].");
        // The objective ends in "for the town" or "for the monastery", so the town follows it as "of".
        SetKeyed(EventKind.UndertakingStarted, "house",
            "{subject} undertook to found {data:objective}[ of {location}].");
        SetKeyed(EventKind.UndertakingFailed, "house",
            "{subject} never founded {data:objective}[ of {location}][, because {data:cause}].");
        SetKeyed(EventKind.UndertakingFailed, "quest",
            "{subject} never found {object}[, because {data:cause}].");
        Set(EventKind.ConspiratorJoined,
            "{subject} drew {object} into a conspiracy against {extra:fig}.");
        Set(EventKind.ConspiracyExposed,
            "The conspiracy of {subject} against {object} was exposed[ at {location}]"
            + "[, {data:manner}][, after {data:years}].");
        Set(EventKind.ConspiracyAttempted,
            "{subject} moved against {object} and failed[ at {location}][, seeking {data:objective}].");
        Set(EventKind.GuardianAssigned,
            "{subject} took {object} into {their:subject} care[ at {location}][, {data:cause}].");
        Set(EventKind.GuardianshipEnded,
            "The guardianship of {object} by {subject} ended[, {data:cause}].");
        Set(EventKind.FigureMoved, "{subject} moved to {location}[, {data:cause}].");
        SetAlt(EventKind.FigureMoved, 1, "{subject} settled in {location}[, {data:cause}].");
        SetAlt(EventKind.FigureMoved, 2, "{subject} removed to {location}[, {data:cause}].");
        // A quarrel names both parties in every line it writes. The one thing a reader of a
        // personal dispute always wants is who it was with, and it is never the location.
        Set(EventKind.DisputeOpened,
            "{subject} fell out with {object}[ at {location}][, over {data:cause}].");
        Set(EventKind.DisputeEscalated,
            "{subject} {data:act} {object}[ at {location}].");
        Set(EventKind.DisputeSettled,
            "The quarrel between {subject} and {object} ended[ at {location}]"
            + "[ when {data:manner}][ before {extra:fig}].");
        // A friendship names both parties in every line, for the reason a quarrel does: the fact
        // is about the two of them, and the town is only where they happened to be standing.
        Set(EventKind.SpouseBetrayed,
            "{subject} turned on {object}, {their:subject} own {data:tie}[ at {location}]"
            + "[, over {data:cause}].");
        Set(EventKind.OfficePassedOver,
            "{subject} was passed over for {data:office}[ at {location}]"
            + "[ in favour of {object}][, having {data:claim}].");
        Set(EventKind.AcquaintanceFormed,
            "{subject} came to know {object}[ at {location}][, through {data:cause}].");
        Set(EventKind.AffinityDeepened,
            "{subject} {data:act} {object}[ at {location}].");
        Set(EventKind.AffinityEnded,
            "The friendship between {subject} and {object} ended[ at {location}]"
            + "[ when {data:manner}].");
        SetKeyed(EventKind.AffinityEnded, "courtship",
            "The courtship between {subject} and {object} ended[ at {location}]"
            + "[ when {data:manner}].");
        Set(EventKind.FriendshipBetrayed,
            "{subject} turned on {object}[ at {location}][, over {data:cause}].");
        Set(EventKind.DuelFought,
            "{subject} met {object}[ at {location}][ over {data:cause}]"
            + "[ and {data:result} {them:object}][, {data:injury}].");
        // The interval clause is the point of the line. A comet on its own is a portent; a comet
        // with the years since the last one written beside it is the beginning of an argument.
        Set(EventKind.ApparitionRecorded,
            "{subject} recorded {data:grade}[ at {location}]"
            + "[, {data:since} after the last].");
        Set(EventKind.SkyClaimMade,
            "{subject} held {data:reading}[, and looked for it in {data:due}].");
        Set(EventKind.SkyClaimConfirmed,
            "The sky bore out {subject}, who held {data:reading}[, in {data:made}].");
        Set(EventKind.SkyClaimRefuted,
            "The sky did not bear out {subject}, who held {data:reading}[, in {data:made}].");
        Set(EventKind.ClaimCarried,
            "{object} came by what {subject} held[, {data:reading}][, at {location}].");
        Set(EventKind.ClaimLost,
            "{object} no longer held what {subject} said[, {data:reading}]"
            + "[, because {data:cause}].");

        Set(EventKind.DynastyFounded, "{the}{subject} rose[ under {object}][ in {location}].");
        Set(EventKind.DynastyEnded, "{the}{subject} died out[ after {data:years}].");
        Set(EventKind.DynastyAscended, "{the}{subject} took the throne of {object}.");

        Set(EventKind.RegionClaimed,
            "{object} extended its reach into {subject}[ under {data:ruler}].");
        Set(EventKind.RegionCeded,
            "{subject} was ceded[ by {data:from}] to {object}[, and with it {location}]"
            + "[, in the peace that ended the {data:war}].");
        Set(EventKind.RegionReleased, "{subject} passed out of the reach of {object}.");

        Set(EventKind.AllianceFormed, "{subject} and {object} swore an alliance.");
        SetAlt(EventKind.AllianceFormed, 1,
            "{subject} and {object} bound themselves in alliance.");
        SetAlt(EventKind.AllianceFormed, 2,
            "An alliance was sworn between {subject} and {object}.");
        Set(EventKind.AllianceBroken,
            "The alliance between {subject} and {object} was broken[ after {data:years}].");
        Set(EventKind.WarDeclared,
            "[{data:ruler} of ]{subject} declared war on {object}[, {data:cause}]. "
            + "So began {the}{location}.");
        SetAlt(EventKind.WarDeclared, 1,
            "{subject} went to war with {object}[, {data:cause}]. So began {the}{location}.");
        SetAlt(EventKind.WarDeclared, 2,
            "War was declared by {subject} upon {object}[, {data:cause}]. "
            + "So began {the}{location}.");
        Set(EventKind.WarJoined,
            "{subject} entered {the}{object} alongside {location}.");
        // The season is the ground's own — see Seasons.Name — and absent in the tropics.
        Set(EventKind.BattleFought,
            "[{cap}in {data:season}, ]{object} prevailed[ over {data:loser}] at {the}{subject}[ under {data:victor}]"
            + "[, {data:odds}][, at a cost of {data:losses} dead].");
        SetAlt(EventKind.BattleFought, 1,
            "[{cap}in {data:season}, ]{object} carried {the}{subject}[ against {data:loser}][ under {data:victor}]"
            + "[, {data:odds}][, at a cost of {data:losses} dead].");
        // The loser is required here, not optional: Warfare writes it for every battle, and a
        // line with no one defeated in it is the omission this wording exists to fix.
        SetAlt(EventKind.BattleFought, 2,
            "[{cap}in {data:season}, ]{object} defeated {data:loser} at {the}{subject}[ under {data:victor}]"
            + "[, {data:odds}][, at a cost of {data:losses} dead].");
        Set(EventKind.SettlementSacked,
            "[{cap}in {data:season}, ]{subject} was sacked by {object}[ under {data:captain}][, losing {data:lost} people].");
        Set(EventKind.WarEnded,
            "{the}{subject} ended[ after {data:years}][, {data:outcome}][ for {object}].");
        Set(EventKind.SiegeBegan,
            "[{cap}in {data:season}, ]{object} invested {location}. So began {the}{subject}.");
        Set(EventKind.SiegeLifted,
            "{the}{subject} was lifted[, {data:cause}].");
        Set(EventKind.SettlementOccupied,
            "[{cap}in {data:season}, ]{subject} fell to {object}[ under {data:captain}] and was held under arms.");
        Set(EventKind.SettlementRestored,
            "{subject} was recovered from {object}[ {data:manner}] and returned to {location}"
            + "[, after {data:years} under occupation].");

        Set(EventKind.ReligionFounded,
            "{the}{subject} was first preached[ by {object}][ at {location}].");
        Set(EventKind.ReligionAdopted, "{subject} came to follow {the}{object}.");
        Set(EventKind.ReligionSchism,
            "{the}{subject} broke from {the}{object}[ at {location}].");
        Set(EventKind.ReligionFaded,
            "{the}{subject} passed out of memory[, {data:years} after it was first preached].");
        Set(EventKind.StateFaithChanged,
            "{subject} took {the}{object} for its own[, under {data:ruler}].");
        Set(EventKind.HolySiteFounded,
            "{subject} was established for {the}{object}[ at {location}][, with {extra:fig} at the founding].");

        // Both name the house, whose name has the town in it.
        Set(EventKind.LettersPostGranted, "{subject} became {data:post} of {the}{object}.");
        Set(EventKind.LettersPostLost, "{subject} ceased to be {data:post} of {the}{object}[ {data:cause}].");

        // The town is in the name of every house but a monastery's, whose line says it.
        Set(EventKind.HouseOfLettersFounded, "{the}{subject} was founded[ by {object}][, for {the}{extra:hol} at {location}].");
        SetKeyed(EventKind.HouseOfLettersFounded, "raised",
            "{the}{extra:lib} became {the}{subject}[, founded by {object}].");
        // The first work lost is a link and the rest are the event's other ids, which a page can list.
        Set(EventKind.HouseOfLettersLost,
            "{the}{subject} was destroyed[ at {location}][, {data:cause}][, with {data:lost} of its works][, {extra:art} among them]"
            + "[. Works saved: {data:saved}].");
        SetKeyed(EventKind.HouseOfLettersLost, "one",
            "{the}{subject} was destroyed[ at {location}][, {data:cause}][, and {extra:art} with it][. Works saved: {data:saved}].");
        SetKeyed(EventKind.HouseOfLettersLost, "spared",
            "{the}{subject} was destroyed[ at {location}][, {data:cause}], but every one of its works was saved: {data:saved}.");
        SetKeyed(EventKind.HouseOfLettersLost, "left",
            "{the}{subject} was left empty of readers[ at {location}][, {data:cause}][, with {data:lost} works still in it][, {extra:art} among them].");
        SetKeyed(EventKind.HouseOfLettersLost, "leftone",
            "{the}{subject} was left empty of readers[ at {location}][, {data:cause}][, with {extra:art} still in it].");

        Set(EventKind.ArtifactCreated,
            "{subject}, {data:kind}, was made[ at {location}][ by {data:maker}][ for {object}].");
        Set(EventKind.ArtifactTaken,
            "{subject} was carried off[ to {location}][ by {object}].");
        Set(EventKind.ArtifactLost, "{subject} was lost[ at {location}][, {data:cause}].");
        Set(EventKind.ArtifactCopied,
            "A copy of {subject} was made[ at {location}][ from the exemplar at {object}][, {data:manner}].");
        Set(EventKind.ArtifactClaimed,
            "{subject} was yielded to {object}[ at {location}] as a term of peace.");
        Set(EventKind.ArtifactGiven,
            "{subject} was given[ to {object}][ at {location}][, {data:manner}].");
        Set(EventKind.ArtifactFound,
            "{subject} was found[ at {location}][ by {object}].");
        Set(EventKind.ArtifactDestroyed,
            "{subject} was destroyed[ at {location}][, {data:cause}].");
        Set(EventKind.ArtifactRecovered,
            "{subject} was recovered[ at {location}][ by {object}][ and brought to {extra:set}].");
        // One copy of a book, found when no other was left. The work is the subject of both lines.
        SetKeyed(EventKind.ArtifactFound, "copy",
            "A copy of {subject} was found[ at {location}].");
        SetKeyed(EventKind.ArtifactRecovered, "copy",
            "A copy of {subject} was recovered[ at {location}][ by {object}][ and brought to {extra:set}].");
        Set(EventKind.ArtifactRevised,
            "{subject} was continued[ at {location}][ under {object}].");
        Set(EventKind.ArtifactCopyLost,
            "The copy of {subject}[ kept at {location}] did not survive[, {data:cause}].");
        SetKeyed(EventKind.ArtifactCopyLost, "left",
            "The copy of {subject}[ kept at {location}] was left behind[, {data:cause}].");

        Set(EventKind.PlagueBegan,
            "[{cap}in {data:season}, ]{the}{data:name} broke out in {subject}[, carrying off {data:lost} people].");
        Set(EventKind.PlagueSpread,
            "[{cap}in {data:season}, ]{the}{data:name} reached {subject}[ from {location}][, carrying off {data:lost} people].");
        Set(EventKind.PlagueEnded,
            "{the}{data:name} burned itself out[ after {data:years}][, having killed {data:dead} in all].");

        Set(EventKind.DisasterStruck,
            "{subject} was struck by {data:kind}[, losing {data:lost} people].");

        Set(EventKind.TradeRouteOpened,
            "Trade opened between {object} and {location}[, {data:mode}], establishing {the}{subject}[. {extra:fig} was the first merchant to travel it].");
        Set(EventKind.TradeRouteFlourished,
            "{the}{subject} flourished[ with traffic at {data:traffic}].");
        Set(EventKind.TradeRouteDeclined,
            "{the}{subject} began to decline[ as traffic fell to {data:traffic}].");
        Set(EventKind.TradeRouteClosed, "{the}{subject} closed[, {data:cause}].");

        // Both name the two towns and neither names the route, which the viewer renders as
        // "A-B route" — so the older wording said the same pair of names twice in one sentence.
        Set(EventKind.RoadBuilt,
            "A road was cut between {object} and {location}, the traffic between them having earned a made way[, with {extra:fig} over the works].");
        Set(EventKind.RoadPaved,
            "The road between {object} and {location} was bridged and paved"
            + "[ after {data:stood} of use][, shortening the way by {data:saved}][, with {extra:fig} over the works].");

        Set(EventKind.BrigandageWorsened,
            "Brigands took to the roads around {subject}[, {data:cause}].");
        Set(EventKind.RevoltBroke,
            "{subject} rose in revolt against {object}[, led by {data:leader}][, {data:cause}].");
        Set(EventKind.RevoltCrushed,
            "The rising in {subject} was put down by {object}[, at a cost of {data:lost} dead].");
        Set(EventKind.RevoltPrevailed,
            "{subject} threw off {object}[ and passed to {location}][, losing {data:lost} people in the rising].");
        Set(EventKind.RevoltSeceded,
            "{subject} broke from {object} and rose as {location}[, under {data:ruler}][, {data:cause}][, losing {data:lost} people in the rising].");
        Set(EventKind.RevoltUsurped,
            "{location} took the throne of {object} after the rising in {subject}[, {data:how}][, at a cost of {data:lost} dead].");

        // The author's sentence and nothing around it: any word added here would be put in their mouth.
        Set(EventKind.HistoryWritten, "{data:text}");
        Set(EventKind.WorldEnded, "{data:name}: {data:text}");
        SetKeyed(EventKind.SettlementAbandoned, "ended", "{subject} was destroyed in {data:cause}.");
        Set(EventKind.FigureOutlived, "{subject} lived through {data:name}.");
        SetKeyed(EventKind.FigureOutlived, "sea",
            "{subject} reached a boat[ from {location}] in {data:name}, and nothing more is known of {them:subject}.");
        SetKeyed(EventKind.FigureOutlived, "unknown",
            "Nobody knows what became of {subject} in {data:name}.");

        Set(EventKind.EarlyMeetingBegan,
            "The {data:who} around {subject} began to meet every {data:every} {data:spot}.");
        Set(EventKind.EarlyMeetingEnded,
            "Nobody came any more to the old meeting place of {subject}, {data:spot}[, after {data:years}].");
        Set(EventKind.EarlyMonumentRaised, "Those who met {data:spot} in {subject} {data:work}.");
        Set(EventKind.EarlyQuarrel, "Two groups of {data:who} fought over {data:over} in {subject}, and {data:dead} died.");
        Set(EventKind.EarlyMigration,
            "A group of some {data:people} {data:who} left {object} for {subject}[ {data:cause}].");
        Set(EventKind.EarlyHardship, "{data:cause} killed some {data:lost} people in {subject}.");
        Set(EventKind.EarlyPeopleLost, "A small group of {data:who} died out in {subject}.");
        SetKeyed(EventKind.EarlyPeopleLost, "tradition",
            "A small group of {data:who} died out in {subject}, and an old tradition ended with it.");

        Set(EventKind.EarlyWayLearned, "Some {data:who} in {subject} learned {data:what}[ from the people of {object}].");
        Set(EventKind.EarlyWayLost, "After a hard year, some farmers in {subject} no longer sowed, and lived by gathering.");
        Set(EventKind.EarlyPeopleLeft,
            "Some {data:people} {data:who} left {subject} as {object} drew nearer, and nothing more is known of them.");
        Set(EventKind.EarlyTribeFormed,
            "As {object} drew nearer, {data:groups} groups of {data:who} in {subject} joined under one name, {data:tribe}, "
            + "and chose {data:chief} as their chief.");
        Set(EventKind.EarlyTribeEnded, "The tribe called {data:tribe} broke up in {subject}, after {data:years}.");
        SetKeyed(EventKind.EarlyTribeEnded, "joined",
            "The last of the tribe called {data:tribe}, in {subject}, became part of {object}, after {data:years}.");
        SetKeyed(EventKind.EarlyTribeEnded, "left",
            "The last of the tribe called {data:tribe} left {subject}, after {data:years}, and nothing more is known of them.");
        SetKeyed(EventKind.EarlyTribeEnded, "died", "The tribe called {data:tribe} died out in {subject}, after {data:years}.");

        Set(EventKind.EarlyRefugeesJoined, "{data:people} people who had left {object} went to live with the {data:who} of {subject}.");
        Set(EventKind.EarlyRefugeesSettled, "{data:people} people who had left {object} made a home in {subject}, outside every realm.");
        Set(EventKind.EarlyTradeBegan, "The {data:who} of {subject} began to trade with {object}: {data:goods}.");
        Set(EventKind.EarlyTradeEnded,
            "With {object} given up, the {data:who} of {subject} lost the town they had traded with for {data:years}.");
        Set(EventKind.EarlyMarriage, "There was a wedding between the {data:who} of {subject} and the people of {object}.");
        Set(EventKind.EarlyPeopleSettled,
            "After {data:years} of trade, some {data:people} {data:who} of {subject} went to live in {object}.");

        Set(EventKind.TownRaided, "The tribe called {data:tribe} raided {subject} and took {data:took}.[ Dead in the town: {data:dead}.]");
        Set(EventKind.RaidBeatenOff, "The tribe called {data:tribe} came to raid {subject} and was driven off.[ Dead in the town: {data:dead}.]");
        SetKeyed(EventKind.RaidBeatenOff, "walls", "The tribe called {data:tribe} came to raid {subject} and could not pass its walls.[ Dead in the town: {data:dead}.]");
        Set(EventKind.TribeHunted, "{subject} sent soldiers after the tribe called {data:tribe}, which lost {data:lost} people.");
        SetKeyed(EventKind.TribeHunted, "nobody", "{subject} sent soldiers after the tribe called {data:tribe}, and they found nobody.");
        Set(EventKind.TribePaid, "After {data:raids} raids, {subject} began to pay the tribe called {data:tribe} to leave {object} alone.");
        Set(EventKind.TribePeace, "After {data:raids} raids, {subject} and the tribe called {data:tribe} made peace.");

        Set(EventKind.FortuneMade, "{subject} grew rich on trade with {object}.");
        Set(EventKind.FortuneLost, "{subject} was ruined when the trade with {object} came to nothing[, and owed money to {extra:fig}].");
        SetKeyed(EventKind.FortuneLost, "road", "{subject} was ruined by a loss on the road to {object}[, and owed money to {extra:fig}].");
        Set(EventKind.DebtPaid, "{subject} paid back {object}[ after {data:years}].");
        Set(EventKind.DebtUnpaid, "After {data:years}, {subject} had still not paid back {object}, who stopped asking.");
        Set(EventKind.PartnersMade, "{subject} and {object} began to trade together in {location}.");
        Set(EventKind.WorkshopOpened, "{subject} opened a workshop in {location}.");
        Set(EventKind.WorkshopLost, "{subject} lost a workshop in the disaster at {location}.");
        SetKeyed(EventKind.WorkshopLost, "fire", "{subject} lost a workshop in the fire at {location}.");
        SetKeyed(EventKind.WorkshopLost, "sack", "{subject} lost a workshop when {location} was sacked.");
        Set(EventKind.AccidentSurvived, "{subject} was brought out alive from a fallen gallery in the mines of {location}[ by {extra:fig}].");
        SetKeyed(EventKind.AccidentSurvived, "sea", "A storm broke the boat of {subject} off {location}[, and {extra:fig} brought the castaway ashore].");
        Set(EventKind.BookSaved, "{subject} saved {the}{object} in the disaster at {location}.");
        SetKeyed(EventKind.BookSaved, "fire", "{subject} carried {the}{object} out of the fire at {location}.");
        SetKeyed(EventKind.BookSaved, "sack", "{subject} hid {the}{object} while {location} was being sacked.");
        Set(EventKind.HolyPlaceKept, "{subject} was given {the}{object} to keep[ at {location}].");
        Set(EventKind.ClerkNamed, "{subject} became a clerk of the town at {location}.");
        Set(EventKind.ClerkDismissed, "{subject} lost the clerk's post when {location} changed hands.");
        Set(EventKind.HoldingGained, "{subject} took over fields at {location}.");
        SetKeyed(EventKind.HoldingGained, "flock", "{subject} took over a flock at {location}.");
        Set(EventKind.HoldingLost, "After a ruinous year at {location}, {subject} had to give up the fields.");
        SetKeyed(EventKind.HoldingLost, "flock", "After a ruinous year at {location}, {subject} had lost the flock.");

        Set(EventKind.FieldsWornOut, "After {data:years} under the plough, the fields around {subject} were worn out.");
        Set(EventKind.LastWoodFelled, "The last great wood of {subject} was felled for {data:use}[ at {location}].");
        Set(EventKind.CountryGrownOver,
            "The country of {subject} had gone back to {data:over}, {data:years} after its people left.");

        Set(EventKind.SeamGaveOut, "A seam of {data:metal} gave out at {subject}.");
        Set(EventKind.MineWorkedOut,
            "The last {data:metal} came out of the mines of {subject}[, after {data:years} of digging].");
        Set(EventKind.SeamFound, "The miners of {subject} struck a new seam of {data:metal}[ {data:deep}][, and {extra:fig} was the one who saw it].");
        Set(EventKind.OreFoundAfar, "Prospectors from {location} found {data:metal} in {subject}, where nobody mined[. {extra:fig} led them].");
        Set(EventKind.MiningRush, "Word of the {data:metal} at {subject} spread, and some {data:people} people came for it.");

        Set(EventKind.ClimatePeriodBegan, "{the}{data:name} set in.");
        SetKeyed(EventKind.ClimatePeriodBegan, "cold",
            "The summers had grown short and the winters long, and people began to speak of {the}{data:name}.");
        SetKeyed(EventKind.ClimatePeriodBegan, "warm",
            "Winter after winter had been mild, and people began to speak of {the}{data:name}.");
        SetKeyed(EventKind.ClimatePeriodBegan, "dry",
            "Year after year the rains had come late or not at all, and people began to speak of {the}{data:name}.");
        SetKeyed(EventKind.ClimatePeriodBegan, "wet",
            "Year after year the rain had not let up, and people began to speak of {the}{data:name}.");
        Set(EventKind.ClimatePeriodEnded, "{the}{data:name} was over[ after {data:years}].");
        Set(EventKind.AshDimmedSun,
            "The ash of the eruption at {subject} dimmed the sun, and the next summers were cold everywhere.");

        Set(EventKind.HerdersBegan, "The people of {subject} live with their {data:beasts}: they winter there, and take the herds to {location} for the summer.");
        SetKeyed(EventKind.HerdersBegan, "desert", "The people of {subject} live between their wells and their pastures. In the good season they take their {data:beasts} to {location}.");
        SetKeyed(EventKind.HerdersBegan, "reindeer", "The people of {subject} live with the reindeer. They winter there, and follow the herds to {location} for the summer.");
        SetKeyed(EventKind.HerdersBegan, "coast", "The people of {subject} live by hunting and fishing. They winter there, and go to {location} for the summer.");
        SetKeyed(EventKind.HerdersBegan, "climate", "Too many harvests had failed in {subject}. Its people left their fields, and now take their {data:beasts} to {location} for the summer.");
        SetKeyed(EventKind.PastureClosed, "coast", "The hunters of {subject} could no longer go to {location}, held by {object}.");
        SetKeyed(EventKind.PastureFound, "coast", "The hunters of {subject} found new summer grounds in {location}.");
        SetKeyed(EventKind.HerdersAtMarket, "coast", "The hunters of {subject} began to come to {object} every year, to trade furs and ivory for grain and iron.");
        SetKeyed(EventKind.HerdersAtMarket, "reindeer", "The herders of {subject} began to come to {object} every year, to trade furs and hides for grain and iron.");
        SetKeyed(EventKind.HerdsPerished, "coast", "Game and fish were so scarce around {subject} that its people went hungry.");
        SetKeyed(EventKind.HerdersSettled, "coast", "After {data:years} of moving with the seasons, the people of {subject} settled down.");
        SetKeyed(EventKind.HerdersSettled, "climate", "After {data:years} of following their herds, the people of {subject} settled down and ploughed: the climate had turned kinder.");
        Set(EventKind.CaravanBegan, "The caravans of {subject} began to carry goods between {object} and {location}.");
        Set(EventKind.CaravanEnded, "After {data:years}, the caravans of {subject} stopped going between {object} and {location}.");
        Set(EventKind.HordeGathered, "{data:chief} of {subject} united {data:count} communities of herders into one horde.");
        Set(EventKind.HordeChiefFollowed, "{data:old} died, and the horde of {subject} followed {data:chief}.");
        SetKeyed(EventKind.HordeStruck, "won", "The horde of {data:chief} plundered {subject}[ and killed {data:dead} people].");
        SetKeyed(EventKind.HordeStruck, "beaten", "The horde of {data:chief} came to {subject} and was beaten off.");
        Set(EventKind.HordeStruck, "The horde of {data:chief} came to {subject}.");
        Set(EventKind.HordePaid, "{subject} paid the horde of {data:chief} to be left alone.");
        SetKeyed(EventKind.HordeEnded, "death", "{data:chief} died, and the horde of {subject} broke up.");
        SetKeyed(EventKind.HordeEnded, "beaten", "Beaten too often, the horde of {data:chief} broke up, and the herders of {subject} went back to their pastures.");
        Set(EventKind.HordeEnded, "The horde of {data:chief} broke up, and the herders of {subject} went back to their pastures.");
        Set(EventKind.PastureClosed, "The herders of {subject} could no longer take their beasts to {location}, held by {object}.");
        Set(EventKind.PastureFound, "The herders of {subject} found new summer pastures in {location}.");
        Set(EventKind.HerdersAtMarket, "The herders of {subject} began to come to {object} every year, to trade {data:beasts} for grain and iron.");
        SetKeyed(EventKind.HerdsPerished, "winter", "A hard winter killed about {data:share}% of the {data:beasts} of {subject}.");
        SetKeyed(EventKind.HerdsPerished, "drought", "A drought killed about {data:share}% of the {data:beasts} of {subject}.");
        Set(EventKind.HerdsPerished, "The {data:beasts} of {subject} died in great numbers.");
        Set(EventKind.HerdersAway, "The army of {object} found {subject} almost empty: its people were away in {location} for the season.");
        SetKeyed(EventKind.HerdersSettled, "conquest", "After {data:years} of following their herds, the people of {subject} settled down under the rule of {object}.");
        SetKeyed(EventKind.HerdersSettled, "goodland", "After {data:years} of following their herds, the people of {subject} settled down and ploughed their winter ground.");
        SetKeyed(EventKind.HerdersSettled, "nopasture", "After {data:years} of following their herds, the people of {subject} had no pasture left to go to, and settled down.");
        SetKeyed(EventKind.HerdersSettled, "lostherds", "After {data:years} of following their herds, the people of {subject} had too few beasts left, and settled down.");
        Set(EventKind.HerdersSettled, "The herders of {subject} settled down.");
        SetKeyed(EventKind.SettlementFamine, "frost", "A late frost had spoiled the harvest, and {subject} went hungry before the next one[, losing {data:lost} people].");
        SetKeyed(EventKind.SettlementFamine, "rain", "Rain had rotted the harvest in the fields, and {subject} went hungry before the next one[, losing {data:lost} people].");
        SetKeyed(EventKind.SettlementFamine, "drought", "The harvest had dried up in the fields, and {subject} went hungry before the next one[, losing {data:lost} people].");
        SetKeyed(EventKind.StoresHeld, "frost", "A late frost had spoiled the harvest, but {subject} lived on its stores until the next one.");
        SetKeyed(EventKind.StoresHeld, "rain", "Rain had rotted the harvest in the fields, but {subject} lived on its stores until the next one.");
        SetKeyed(EventKind.StoresHeld, "drought", "The harvest had dried up in the fields, but {subject} lived on its stores until the next one.");
        Set(EventKind.StoresHeld, "{subject} lived on its stores until the next harvest.");
        SetKeyed(EventKind.WintersLearned, "stores", "After {data:hard} years of hunger or cold, the towns of {subject} kept larger stores.");
        SetKeyed(EventKind.WintersLearned, "ready", "The people of {subject} had learned to live through hard winters: stores were full, roofs were sound and roads stayed open longer.");
        Set(EventKind.WintersLearned, "The people of {subject} had learned to get through bad seasons.");
        Set(EventKind.HarvestLeftStanding, "The men of {subject} were at war when the crops were ripe, and part of the harvest was left standing.");
        Set(EventKind.GrainLevied, "{subject} took grain from {data:villages} of its towns and villages to feed {object}.");
        Set(EventKind.FedByRoads, "{subject} had come to live more on food from the roads than on its own fields. Most of it came from {object}.");
        Set(EventKind.StoresSent, "{subject} sent part of its stores to {object}, where people were starving.");
        Set(EventKind.GrewByArrivals, "{subject} had grown to a thousand people, and owed more of them to those who came from elsewhere than to its own births.");
        Set(EventKind.MurrainBegan, "{the}{data:name} broke out among the {data:beasts} of {subject}.");
        Set(EventKind.MurrainEnded,
            "{the}{data:name} was over[ after {data:years}][, having reached the herds of {data:reached} towns].");
        Set(EventKind.FisheryFailed, "The nets of {subject} came up empty: its waters had been fished out.");
        Set(EventKind.FisheryReturned, "The fish came back to the waters of {subject}[ after {data:years}][, and {extra:fig} brought in the first full nets].");

        Set(EventKind.DearYear,
            "A dear year in {subject}: {data:good} cost {data:times} its usual price[, {data:cause}].");
        Set(EventKind.CoinDebased,
            "[{data:ruler} of ]{subject} put less silver in the coin, and it was soon worth {data:worth}[, {data:cause}].");
        Set(EventKind.CoinReformed,
            "[{data:ruler} of ]{subject} called in the bad coin and struck good silver again[, after {data:years}].");
        Set(EventKind.MarketRuined,
            "The market of {subject} was ruined[, {data:cause}][, and {object} lost everything with it].");

        Set(EventKind.HomageSworn,
            "[{data:ruler} of ]{subject} swore homage to {object}[ after {the}{extra:war}][, {data:cause}], "
            + "and owed it tribute from then on.");
        Set(EventKind.TributeRefused,
            "[{data:ruler} of ]{subject} refused {object} its tribute[, after {data:years}][, {data:cause}].");
        Set(EventKind.RefugeesCrossed,
            "{data:people} people of {subject} went over to {object} and settled at {location}[, {data:why}].");
        Set(EventKind.RefugeesRefused, "{object} turned away the people of {subject}.");
        Set(EventKind.RefugeesInTheWild,
            "{data:people} people of {subject} took to the wild in {location}.");

        Set(EventKind.VassalFreed,
            "{subject} was no longer the vassal of {object}[, after {data:years}][, {data:cause}].");
        Set(EventKind.VassalAnnexed,
            "{object} took {subject}, its vassal for {data:years}, into its own realm[, {data:cause}].");
        Set(EventKind.CompanyRaised,
            "{cap}{data:company} was raised at {subject}[ under {object}], {data:men} soldiers left over from {the}{extra:war}.");
        Set(EventKind.CompanyHired,
            "{subject} took {data:company} into its pay[ under {extra:fig}] in {the}{object}.");
        Set(EventKind.CompanyTurnedRobber,
            "{cap}{data:company} took to robbing the roads around {subject}[, left unpaid by {object}].");
        Set(EventKind.CompanyDisbanded, "{cap}{data:company} broke up at {subject} after {data:years}, {data:cause}.");

        Set(EventKind.TechniqueFound, "{cap}{data:technique} was first worked out in {subject}[, by {object}].");
        SetKeyed(EventKind.TechniqueFound, "again",
            "{cap}{data:technique}, which the world had forgotten, was worked out anew in {subject}[, by {object}].");
        Set(EventKind.TechniqueReached, "{cap}{data:technique} reached {subject}, at {location}, from {object}.");
        Set(EventKind.TechniqueWritten, "A treatise on {data:technique} was written in {subject}.");
        Set(EventKind.TechniqueLost,
            "Nobody was left who knew {data:technique}, last practised in {subject}[, {data:years} after it was learned].");
        SetKeyed(EventKind.TechniqueLost, "written",
            "Nobody was left who practised {data:technique}, last seen in {subject}, and only a treatise remembered it.");
        Set(EventKind.TechniqueRestored,
            "{cap}{data:technique} was learned again in {subject}, out of a treatise[, {data:years} after it was lost].");

        Set(EventKind.HeresyArose,
            "At {location}, some of those who followed {the}{subject} began to teach that {data:claim}[, {object} first among them].");
        SetSelf(EventKind.TechniqueFound, "[{self:object}{cap}worked out {data:technique} in {subject}.]");
        SetSelf(EventKind.HeresyArose,
            "[{self:object}{cap}began to teach at {location} that {data:claim}, against {the}{subject}.]");
        SetSelf(EventKind.HeresyTried, "[{self:object}{cap}was tried at {location} for teaching against the faith.]");
        Set(EventKind.HeresyForbidden,
            "{subject} forbade anybody to teach that {data:claim}[, as some did at {location}].");
        Set(EventKind.HeresyTried,
            "{subject} tried the heretics of {location}, and {data:dead} died[, {object} among them].");
        Set(EventKind.HeresyAccepted,
            "After {data:years} of quarrel, {the}{subject} took in the teaching that {data:claim}.");
        Set(EventKind.HeresyEnded, "Nobody taught any more that {data:claim}, {data:years} after it was first said at {location}.");
        SetKeyed(EventKind.HeresyEnded, "putdown",
            "The trials had done their work: {data:years} after it was first said at {location}, nobody taught any more that {data:claim}.");

        Set(EventKind.TownBurned,
            "A great fire took {data:part} in {subject}[, and {data:lost} people with them][. The homeless made for {object}].");
        Set(EventKind.TownRebuilt, "{subject} rebuilt what the fire had taken, {data:how}[, after {data:since}].");
        Set(EventKind.WaterSickened, "{cap}{data:water} sickened {subject}, and {data:lost} people died.");
        Set(EventKind.WaterBrought, "{subject} gave itself clean water: {data:work}.");

        Set(EventKind.OmenSeen, "At {subject}, {data:sign}.");
        Set(EventKind.OmenRemembered, "At {subject}, {data:what} would later be told as a warning.");

        Set(EventKind.RumourGrown, "In {subject}, they say that {data:said} people died at {location}.");
        Set(EventKind.RumourBlamed, "In {subject}, they say that {object} had a hand in what befell {location}.");
        Set(EventKind.RumourPunished, "In {subject}, they say that {location} paid for not following {the}{extra:rel}.");
        Set(EventKind.RumourMisplaced, "In {subject}, they say that it happened to {object}, and nobody there names {location}.");
        Set(EventKind.RumourDenied, "In {subject}, nobody will say what was done at {location}.");
        Set(EventKind.RumourWon, "In {subject}, they say that they won {the}{location} against {object}.");
        Set(EventKind.RumourBetrayed, "In {subject}, they say that {the}{location} was lost by treason, and never to {object}.");
        Set(EventKind.RumourSurvivors, "In {subject}, they say that the last of {object} still live somewhere, and will come back.");

        Set(EventKind.NightKilling, "{subject} was found dead one morning[ at {location}]. Nobody had heard anything.");
        SetSelf(EventKind.NightKilling, "[{self:subject}{cap}was found dead one morning[ at {location}]. Nobody had heard anything.]");
        Set(EventKind.ThingStolen, "{cap}{the}{subject} was gone from {location} one morning, and no lock was broken.");
        Set(EventKind.GoodsSmuggled, "Grain came into {subject} by night, and nobody had paid a toll on it.");
        Set(EventKind.RisingStirred, "At {subject}, somebody was paying for everybody's drink and asking what {object} had ever done for them.");
        Set(EventKind.GroupUncovered, "At {subject}, word got out about {data:group}, {data:years} after its first meeting.");
        Set(EventKind.GroupTried, "{subject} tried those it could find of {data:group}, and {data:dead} died[, {object} among them].");
        SetSelf(EventKind.GroupTried, "[{self:object}{cap}was tried at {subject} as one of {data:group}.]");

        Set(EventKind.Unknown, "Something happened.");

        // The person is the implied subject. Nested role-gates wrap the optional clauses so a
        // dropped office or a missing birthplace does not force a duplicate of the whole sentence,
        // and {cap} starts the line after the gate rather than gluing Was onto it.
        SetSelf(EventKind.FigureBorn,
            "[{self:subject}{cap}was born[ to {extra:fig} and {object}][ in {location}].]"
            + "[{self:object}{extra:fig} bore a {data:child}, {subject}[, at {location}].]"
            + "[{self:extra}{cap}bore {them:object} a {data:child}, {subject}[, at {location}].]");
        SetSelf(EventKind.FigureDied,
            "[{self:subject}{cap}died[ as {data:office}][ {data:aged}]"
            + "[, of {data:cause}][, and the court named {data:suspect}].]"
            + "[{as:suspect}{cap}was named in the death of {subject}[, of {data:cause}].]"
            + "[{not:suspect}{self:extra}{subject} {data:familyVerb}[, of {data:cause}]"
            + "[, and the court named {data:suspect}].]");
        SetAltSelf(EventKind.FigureDied, 1,
            "[{self:subject}{cap}breathed {their:self} last[ as {data:office}][ {data:aged}]"
            + "[, of {data:cause}][, and the court named {data:suspect}].]"
            + "[{as:suspect}{cap}was named in the death of {subject}[, of {data:cause}].]"
            + "[{not:suspect}{self:extra}{subject} {data:familyVerb}[, of {data:cause}]"
            + "[, and the court named {data:suspect}].]");
        SetKeyedSelf(EventKind.FigureDied, "ended",
            "[{self:subject}{cap}died in {data:cause}[, as {data:office}][, {data:aged}].]"
            + "[{self:extra}{subject} died in {data:cause}.]");
        SetKeyedSelf(EventKind.FigureDied, "executed",
            "[{self:subject}{cap}was put to death[ as {data:office}][ {data:aged}][, {data:reason}].]"
            + "[{self:extra}{subject} was put to death[, {data:reason}].]");
        SetSelf(EventKind.EpithetEarned,
            "Passed into memory as {data:styled}[, {data:reason}].");
        SetSelf(EventKind.RulerCrowned,
            "Became {data:title} of {object}[ at {location}][, {data:claim}].");
        SetKeyedSelf(EventKind.RulerCrowned, "elective",
            "Was chosen as {data:title} of {object}[ at {location}].");
        SetSelf(EventKind.RulerDeposed,
            "Was deposed as {data:title} of {object}[, {data:cause}].");
        SetSelf(EventKind.FigureMarried, "Married {other}[ at {location}].");
        SetAltSelf(EventKind.FigureMarried, 1,
            "Was wed to {other}[ at {location}].");
        SetKeyedSelf(EventKind.FigureMarried, "courtship",
            "Married {other}, having courted {them:other}[ at {location}].");
        SetSelf(EventKind.RulerTermEnded,
            "Laid down the office of {data:title}[ of {object}][ after {data:years}].");
        SetSelf(EventKind.RegencyBegan,
            "[{self:subject}{cap}governed as regent for {object}[, a child of {data:age}].]"
            + "[{self:object}{cap}came under the regency of {other}[, at the age of {data:age}].]");
        SetSelf(EventKind.RegencyEnded,
            "[{self:subject}{cap}came of age and took {object} in hand.]"
            + "[{self:object}{cap}ended the regency over {other}.]");
        SetSelf(EventKind.SuccessionDisputed,
            "[{self:subject}{cap}prevailed over {other} in a disputed succession[ in {location}].]"
            + "[{self:object}{cap}lost a disputed succession to {other}[ in {location}].]");
        SetSelf(EventKind.HeirAdopted,
            "[{self:subject}{cap}adopted {other} as heir[ at {location}].]"
            + "[{self:object}{cap}was adopted as heir by {other}[ at {location}].]");
        SetSelf(EventKind.RulerAbdicated,
            "Abdicated as {data:title} of {object}[, {data:cause}].");
        SetSelf(EventKind.OfficeGranted,
            "Was made {data:office}[ of {object}][ at {location}][, {data:claim}].");
        SetAltSelf(EventKind.OfficeGranted, 1,
            "Was named {data:office}[ of {object}][ at {location}][, {data:claim}].");
        SetAltSelf(EventKind.OfficeGranted, 2,
            "Took up the office of {data:office}[ of {object}][ at {location}][, {data:claim}].");
        SetKeyedSelf(EventKind.OfficeGranted, "seated",
            "Was made {data:office} of {object}[, {data:claim}].");
        SetKeyedSelf(EventKind.OfficeGranted, "seated.1",
            "Was named {data:office} of {object}[, {data:claim}].");
        SetSelf(EventKind.OfficeRevoked,
            "Was stripped of the office of {data:office}[ of {object}][, {data:cause}].");
        SetSelf(EventKind.OccupationTaken,
            "Took to {data:occupation}[ at {location}].");
        SetAltSelf(EventKind.OccupationTaken, 1,
            "Turned to {data:occupation}[ at {location}].");
        SetKeyedSelf(EventKind.OccupationTaken, "young",
            "Was bred to {data:occupation}[ at {location}].");
        SetKeyedSelf(EventKind.OccupationTaken, "young.1",
            "Was put to {data:occupation}[ at {location}].");
        SetSelf(EventKind.CraftTaken,
            "Was set to the trade of {data:craft}[ in {location}].");
        SetAltSelf(EventKind.CraftTaken, 1,
            "Entered the trade of {data:craft}[ in {location}].");
        SetSelf(EventKind.CraftAdvanced,
            "Was made a {data:grade}[ in {location}][, {data:claim}].");
        SetSelf(EventKind.FortuneMade, "Grew rich on trade with {object}.");
        SetSelf(EventKind.FortuneLost, "Was ruined when the trade with {object} came to nothing[, and owed money to {extra:fig}].");
        SetKeyedSelf(EventKind.FortuneLost, "road", "Was ruined by a loss on the road to {object}[, and owed money to {extra:fig}].");
        SetSelf(EventKind.DebtPaid, "Paid back {object}[ after {data:years}].");
        SetSelf(EventKind.DebtUnpaid, "After {data:years}, had still not paid back {object}, who stopped asking.");
        SetSelf(EventKind.PartnersMade, "Began to trade in {location} with {object}.");
        SetSelf(EventKind.WorkshopOpened, "Opened a workshop in {location}.");
        SetSelf(EventKind.WorkshopLost, "Lost a workshop in the disaster at {location}.");
        SetKeyedSelf(EventKind.WorkshopLost, "fire", "Lost a workshop in the fire at {location}.");
        SetKeyedSelf(EventKind.WorkshopLost, "sack", "Lost a workshop when {location} was sacked.");
        SetSelf(EventKind.AccidentSurvived, "Was brought out alive from a fallen gallery in the mines of {location}[ by {extra:fig}].");
        SetKeyedSelf(EventKind.AccidentSurvived, "sea", "Lived when a storm broke the boat off {location}[, and was brought ashore by {extra:fig}].");
        SetSelf(EventKind.BookSaved, "Saved {the}{object} in the disaster at {location}.");
        SetKeyedSelf(EventKind.BookSaved, "fire", "Carried {the}{object} out of the fire at {location}.");
        SetKeyedSelf(EventKind.BookSaved, "sack", "Hid {the}{object} while {location} was being sacked.");
        SetSelf(EventKind.HolyPlaceKept, "Was given {the}{object} to keep[ at {location}].");
        SetSelf(EventKind.ClerkNamed, "Became a clerk of the town at {location}.");
        SetSelf(EventKind.ClerkDismissed, "Lost the clerk's post when {location} changed hands.");
        SetSelf(EventKind.HoldingGained, "Took over fields at {location}.");
        SetKeyedSelf(EventKind.HoldingGained, "flock", "Took over a flock at {location}.");
        SetSelf(EventKind.HoldingLost, "Had to give up the fields after a ruinous year at {location}.");
        SetKeyedSelf(EventKind.HoldingLost, "flock", "Lost the flock in a ruinous year at {location}.");
        SetSelf(EventKind.WorkRaised,
            "Was a master of the works at {location}[, called from {extra:set}].");
        SetKeyedSelf(EventKind.WorkRaised, "walls",
            "Raised the walls of {object} as master of the works[, called from {extra:set}].");
        SetKeyedSelf(EventKind.WorkRaised, "house",
            "Raised {the}{object}[ at {location}] as master of the works[, called from {extra:set}].");
        SetSelf(EventKind.RankGranted,
            "Was raised to {data:rank}[ in the army of {object}][, {data:claim}].");
        SetAltSelf(EventKind.RankGranted, 1,
            "Rose to {data:rank}[ in the army of {object}][, {data:claim}].");
        SetSelf(EventKind.JourneyMade,
            "Travelled to {location}[, {data:purpose}]"
            + "[ {the}{extra:hol}][ {the}{extra:rel}][ {extra:civ}]"
            + "[ along {the}{extra:rte}].");
        SetAltSelf(EventKind.JourneyMade, 1,
            "Journeyed to {location}[, {data:purpose}]"
            + "[ {the}{extra:hol}][ {the}{extra:rel}][ {extra:civ}]"
            + "[ along {the}{extra:rte}].");
        // A levy is not a merchant's errand or a pilgrim's vow, and "travelled" undersells being
        // called up. Keyed on the same voice a coronation already uses to pick its own wording —
        // see Houses.cs for the elective case this mechanism was built for.
        SetKeyedSelf(EventKind.JourneyMade, "campaign", "Marched to {location} with the host.");
        SetKeyedSelf(EventKind.JourneyMade, "voyage", "Shipped out for {location}[ along {the}{extra:rte}].");
        SetKeyedSelf(EventKind.JourneyMade, "voyage.1", "Sailed to {location} and back[ along {the}{extra:rte}].");
        SetKeyedSelf(EventKind.JourneyMade, "works", "Was called to the works at {location}[ on {the}{extra:hol}].");
        SetKeyedSelf(EventKind.JourneyMade, "questask",
            "[{self:subject}{cap}went to {location} to ask[ {extra:fig}] about {object}.]"
            + "[{self:extra}{subject} came to ask about {object}.]");
        SetKeyedSelf(EventKind.JourneyMade, "questread",
            "Went to {location} to read about {object}[ in {extra:art}].");
        SetKeyedSelf(EventKind.JourneyMade, "questgo",
            "Followed the trail of {object} to {location}.");
        SetKeyedSelf(EventKind.JourneyMade, "questsearch",
            "Searched for {object} at {location}.");
        SetKeyedSelf(EventKind.JourneyMade, "pilgrimage",
            "Made the pilgrimage to {location}[ and prayed at {the}{extra:hol}].");
        SetKeyedSelf(EventKind.JourneyMade, "pilgrimage.1",
            "Went as a pilgrim to {location}[, to pray at {the}{extra:hol}].");
        SetKeyedSelf(EventKind.JourneyMade, "pilgrimageopen",
            "Set out on pilgrimage to {location}[, bound for {the}{extra:hol}].");
        SetKeyedSelf(EventKind.JourneyMade, "pilgrimageclose",
            "Made the pilgrimage to {location}[ and prayed at {the}{extra:hol}], "
            + "keeping {their:self} vow[ after {data:years}].");
        SetKeyedSelf(EventKind.JourneyMade, "tradeopen",
            "Went to {location} to open a lasting trade[ along {the}{extra:rte}].");
        SetKeyedSelf(EventKind.JourneyMade, "tradeclose",
            "Travelled once more to {location}[ along {the}{extra:rte}], "
            + "and made the trade a lasting one[ after {data:years}].");
        SetKeyedSelf(EventKind.JourneyMade, "missionopen",
            "Began a missionary circuit through {location}[, {data:purpose}]"
            + "[ {the}{extra:hol}][ {the}{extra:rel}].");
        SetKeyedSelf(EventKind.JourneyMade, "missionclose",
            "Travelled to {location}[, {data:purpose}][ {the}{extra:hol}][ {the}{extra:rel}]"
            + ", and so completed {their:self} missionary circuit[ after {data:years}].");
        SetKeyedSelf(EventKind.JourneyMade, "embassyopen",
            "Went to {location} on an embassy[ to {extra:civ}].");
        SetKeyedSelf(EventKind.JourneyMade, "embassyclose",
            "Went again to {location}[ as a guest of {extra:civ}], "
            + "and so concluded {their:self} embassy[ after {data:years}].");
        SetSelf(EventKind.JourneyWaylaid,
            "Came to grief[ on the way to {location}][, {data:cause}].");
        SetSelf(EventKind.FigureWounded,
            "Was {data:severity} wounded at {the}{object}[, {data:injury}].");
        SetSelf(EventKind.UndertakingStarted,
            "[{self:subject}{cap}undertook {data:objective}[, bound for {location}].]"
            + "[{self:object}{subject} undertook {data:objective}[, bound for {location}].]");
        // Same fix as the world line above, and the same reason: for the four journey kinds the
        // objective already says where, so {location} would only repeat it.
        SetKeyedSelf(EventKind.UndertakingStarted, "journey",
            "[{self:subject}{cap}vowed {data:objective}.]"
            + "[{self:object}{subject} vowed {data:objective}.]");
        SetKeyedSelf(EventKind.UndertakingStarted, "revenge",
            "[{self:subject}{cap}swore {data:objective}[ after the defeat at {location}].]"
            + "[{self:object}{subject} swore {data:objective}.]");
        SetSelf(EventKind.UndertakingCompleted,
            "[{self:subject}{cap}completed {data:objective}[ at {location}][, after {data:years}].]"
            + "[{self:object}{subject} completed {data:objective}[ at {location}].]"
            + "[{self:extra}{cap}helped {subject} complete {data:objective}.]");
        SetKeyedSelf(EventKind.UndertakingCompleted, "journey",
            "[{self:subject}{cap}completed {data:objective}[, after {data:years}].]"
            + "[{self:object}{subject} completed {data:objective}.]"
            + "[{self:extra}{cap}helped {subject} complete {data:objective}.]");
        SetSelf(EventKind.UndertakingFailed,
            "[{self:subject}{cap}could not complete {data:objective}[ at {location}][, because {data:cause}].]"
            + "[{self:object}{subject} could not complete {data:objective}[, because {data:cause}].]"
            + "[{self:extra}{cap}was implicated when {subject} failed to complete {data:objective}.]");
        SetKeyedSelf(EventKind.UndertakingCompleted, "revenge",
            "[{self:subject}{cap}had {data:objective}[ at {location}][, after {data:years}].]"
            + "[{self:object}{subject} had {data:objective}[ at {location}].]"
            + "[{self:extra}{cap}helped {subject} to {data:objective}.]");
        SetKeyedSelf(EventKind.UndertakingFailed, "revenge",
            "[{self:subject}{cap}was denied {data:objective}[ at {location}][, because {data:cause}].]"
            + "[{self:object}{subject} was denied {data:objective}[, because {data:cause}].]");
        SetKeyedSelf(EventKind.UndertakingFailed, "journey",
            "[{self:subject}{cap}could not complete {data:objective}[, because {data:cause}].]"
            + "[{self:object}{subject} could not complete {data:objective}[, because {data:cause}].]"
            + "[{self:extra}{cap}was implicated when {subject} failed to complete {data:objective}.]");
        SetKeyedSelf(EventKind.UndertakingStarted, "work",
            "[{self:subject}{cap}began {data:objective}[ at {location}][, ordered by {object}].]"
            + "[{self:object}{cap}ordered {data:objective}[ at {location}] from {subject}.]");
        SetKeyedSelf(EventKind.UndertakingStarted, "book",
            "[{self:subject}{cap}began to write {data:objective}[, {object},][ at {location}].]"
            + "[{self:object}{subject} began to write {data:objective}[ at {location}].]");
        SetKeyedSelf(EventKind.UndertakingCompleted, "work",
            "[{self:subject}{cap}finished {data:objective}[ at {location}][, after {data:years}][: {extra:art}].]");
        SetKeyedSelf(EventKind.UndertakingCompleted, "book",
            "[{self:subject}{cap}finished {data:objective}[, {object},][ at {location}][, after {data:years}][: {extra:art}].]"
            + "[{self:object}{subject} finished {data:objective}[ at {location}][: {extra:art}].]");
        SetKeyedSelf(EventKind.UndertakingFailed, "work",
            "[{self:subject}{cap}never finished {data:objective}[ at {location}][, because {data:cause}].]"
            + "[{self:object}{subject} never finished {data:objective}[, because {data:cause}].]");
        SetKeyedSelf(EventKind.UndertakingFailed, "book",
            "[{self:subject}{cap}never finished {data:objective}[, {object}][, because {data:cause}].]"
            + "[{self:object}{subject} never finished {data:objective}[, because {data:cause}].]");
        SetKeyedSelf(EventKind.UndertakingStarted, "quest",
            "[{self:subject}{cap}set out to find {object}[, last heard of at {location}].]");
        SetKeyedSelf(EventKind.UndertakingStarted, "house",
            "[{self:subject}{cap}undertook to found {data:objective}[ of {location}].]");
        SetKeyedSelf(EventKind.UndertakingFailed, "house",
            "[{self:subject}{cap}never founded {data:objective}[ of {location}][, because {data:cause}].]");
        SetSelf(EventKind.LettersPostGranted, "[{self:subject}{cap}became {data:post} of {the}{object}.]");
        SetSelf(EventKind.LettersPostLost,
            "[{self:subject}{cap}ceased to be {data:post} of {the}{object}[ {data:cause}].]");
        SetSelf(EventKind.HouseOfLettersFounded, "[{self:object}{cap}founded {the}{subject}[ at {location}].]");
        SetKeyedSelf(EventKind.HouseOfLettersFounded, "raised",
            "[{self:object}{cap}founded {the}{subject}, where {the}{extra:lib} had stood.]");
        SetKeyedSelf(EventKind.UndertakingFailed, "quest",
            "[{self:subject}{cap}never found {object}[, because {data:cause}].]");
        SetSelf(EventKind.ConspiratorJoined,
            "[{self:subject}{cap}drew {other} into a conspiracy against {extra:fig}.]"
            + "[{self:object}{cap}joined {other} in a conspiracy against {extra:fig}.]");
        SetSelf(EventKind.ConspiracyExposed,
            "[{self:subject}{the}conspiracy against {other} was exposed[, {data:manner}].]"
            + "[{self:object}{cap}discovered the conspiracy of {other}.]"
            + "[{self:extra}{cap}was implicated in {subject}'s conspiracy against {object}.]");
        SetSelf(EventKind.ConspiracyAttempted,
            "[{self:subject}{cap}moved against {other}, and failed.]"
            + "[{self:object}{cap}survived an attempt by {other}.]"
            + "[{self:extra}{cap}was implicated in {subject}'s attempt on {object}.]");
        SetSelf(EventKind.GuardianAssigned,
            "[{self:subject}{cap}took {other} into {their:self} care.]"
            + "[{self:object}{cap}was taken into the care of {other}.]");
        SetSelf(EventKind.GuardianshipEnded,
            "[{self:subject}{cap}{their:self} care of {other} ended[, {data:cause}].]"
            + "[{self:object}{cap}{their:self} guardianship under {other} ended[, {data:cause}].]");
        SetSelf(EventKind.FigureMoved, "Moved to {location}[, {data:cause}].");
        SetAltSelf(EventKind.FigureMoved, 1,
            "Settled in {location}[, {data:cause}].");
        SetAltSelf(EventKind.FigureMoved, 2,
            "Removed to {location}[, {data:cause}].");
        // The same episode from either side. One record, two readings: the aggrieved party fell
        // out with someone, and the other party was fallen out with, and neither page is a
        // separate incident.
        SetSelf(EventKind.DisputeOpened,
            "[{self:subject}{cap}{they:self} fell out with {other}[, over {data:cause}].]"
            + "[{self:object}{other} fell out with {them:self}[, over {data:cause}].]");
        // {data:act} is a bare transitive verb ("insulted", "befriended", ...) with no subject of
        // its own, by design — see Disputes.StageVerb / Affinities.StageVerb. The world line
        // supplies the subject as a name; this page supplies it as a pronoun instead, which is the
        // fix for a line that used to open on the bare verb ("Insulted Stanit.") with {other} named
        // right after it and nobody in the sentence doing the insulting.
        SetSelf(EventKind.DisputeEscalated,
            "[{self:subject}{cap}{they:self} {data:act} {other}.]"
            + "[{self:object}{other} {data:act} {them:self}.]");
        SetSelf(EventKind.DisputeSettled,
            "[{self:subject}{the}quarrel with {other} ended[ when {data:manner}].]"
            + "[{self:object}{the}quarrel with {other} ended[ when {data:manner}].]"
            + "[{self:extra}{cap}{they:self} judged between {subject} and {object}.]");
        SetSelf(EventKind.SpouseBetrayed,
            "[{self:subject}{cap}{they:self} turned on {other}, {their:self} own {data:tie}"
            + "[, over {data:cause}].]"
            + "[{self:object}{cap}was betrayed by {other}[, over {data:cause}].]");
        SetSelf(EventKind.OfficePassedOver,
            "[{self:subject}{cap}was passed over for {data:office}[ in favour of {other}]"
            + "[, having {data:claim}].]"
            + "[{self:object}{cap}was given {data:office} over {other}.]");
        // Symmetric: nobody is the acting party in an acquaintance, so both roles get the same
        // pronoun-led clause rather than one of them reading as the one who did the knowing.
        SetSelf(EventKind.AcquaintanceFormed,
            "[{self:subject}{cap}{they:self} came to know {other}[, through {data:cause}].]"
            + "[{self:object}{cap}{they:self} came to know {other}[, through {data:cause}].]");
        // Same fix and the same reason as DisputeEscalated above: {data:act} is deliberately a bare
        // verb, and the pronoun that used to be missing is what turned "Did a good turn for
        // Stanit." — a sentence about Stanit with nobody doing anything for them — into a sentence
        // that says who did.
        SetSelf(EventKind.AffinityDeepened,
            "[{self:subject}{cap}{they:self} {data:act} {other}.]"
            + "[{self:object}{other} {data:act} {them:self}.]");
        SetSelf(EventKind.AffinityEnded,
            "[{self:subject}{the}friendship with {other} ended[ when {data:manner}].]"
            + "[{self:object}{the}friendship with {other} ended[ when {data:manner}].]");
        SetKeyedSelf(EventKind.AffinityEnded, "courtship",
            "[{self:subject}{the}courtship with {other} ended[ when {data:manner}].]"
            + "[{self:object}{the}courtship with {other} ended[ when {data:manner}].]");
        SetSelf(EventKind.FriendshipBetrayed,
            "[{self:subject}{cap}{they:self} turned on {other}[, over {data:cause}].]"
            + "[{self:object}{cap}was betrayed by {other}[, over {data:cause}].]");
        SetSelf(EventKind.DuelFought,
            "[{self:subject}{cap}{they:self} met {other}[ over {data:cause}]"
            + "[ and {data:result} {them:other}].]"
            + "[{self:object}{cap}was {data:result} by {other}[ over {data:cause}].]");
        SetSelf(EventKind.ApparitionRecorded,
            "Recorded {data:grade}[ at {location}][, {data:since} after the last].");
        SetSelf(EventKind.SkyClaimMade,
            "Held {data:reading}[, and looked for it in {data:due}].");
        SetSelf(EventKind.SkyClaimConfirmed,
            "The sky bore out what {they:self} held[, {data:reading}][ — said in {data:made}].");
        SetSelf(EventKind.SkyClaimRefuted,
            "The sky did not bear out what {they:self} held[, {data:reading}][ — said in {data:made}].");
        SetSelf(EventKind.ClaimCarried,
            "[{self:subject}{cap}what {they:self} held was copied into {object}[ at {location}].]");
        SetSelf(EventKind.ClaimLost,
            "[{self:subject}{object} no longer held what {they:self} said]"
            + "[{self:subject}, because {data:cause}].");
        SetSelf(EventKind.DynastyFounded,
            "[{self:object}{cap}raised {the}{subject}[ in {location}].]");
        SetSelf(EventKind.DynastyAscended,
            "[{self:extra}{cap}took the throne of {object} in the name of {the}{subject}.]");
        SetSelf(EventKind.RegionClaimed,
            "[{as:ruler}{cap}claimed {subject} for {object}.]");
        SetSelf(EventKind.SettlementFounded,
            "[{self:extra}{cap}founded {subject}[ for {object}].]");
        SetSelf(EventKind.WarDeclared,
            "[{as:ruler}{cap}declared war on {object}[, {data:cause}]. So began {the}{location}.]"
            + "[{not:ruler}{subject} declared war[, {data:cause}]. So began {the}{location}.]");
        // The joining ruler is extra, not a named data slot: the three named slots are already
        // the joiner, the war and the ally who called them.
        SetSelf(EventKind.MarketRuined, "[{self:object}{cap}lost everything with the market of {subject}[, {data:cause}].]");
        SetSelf(EventKind.CoinDebased,
            "[{as:ruler}{cap}put less silver in the coin of {subject}[, {data:cause}].]");
        SetSelf(EventKind.CoinReformed, "[{as:ruler}{cap}struck good silver again for {subject}.]");
        SetSelf(EventKind.HomageSworn,
            "[{as:ruler}{cap}swore homage to {object} for {subject}[ after {the}{extra:war}][, {data:cause}].]");
        SetSelf(EventKind.TributeRefused,
            "[{as:ruler}{cap}refused {object} the tribute of {subject}[, {data:cause}].]");
        SetSelf(EventKind.CompanyRaised, "[{self:object}{cap}raised {data:company} at {subject}.]");
        SetSelf(EventKind.CompanyHired, "[{self:extra}{cap}led {data:company} into the pay of {subject}, in {the}{object}.]");
        SetSelf(EventKind.CompanyTurnedRobber, "[{self:extra}{cap}took {data:company} to robbing the roads around {subject}.]");
        SetSelf(EventKind.CompanyDisbanded, "[{self:extra}{cap}saw {data:company} break up at {subject}, {data:cause}.]");
        SetSelf(EventKind.WarJoined,
            "[{self:extra}{cap}entered {the}{object} alongside {location}.]");
        // The plain .self line below is the fallback for a witness whose CampaignRole the caller
        // did not supply — normal rendering picks one of the three keyed lines beneath it instead,
        // driven by role rather than by data on the shared event: the same engagement is witnessed
        // by a commander, a soldier and a besieged townsman at once, and no one of them owns the
        // event the way a coronation's subject owns theirs. See TemplateFor(HistoryEvent, EntityId,
        // string?) for where the role argument is read.
        SetSelf(EventKind.BattleFought,
            "[{as:victor}{cap}prevailed[ over {data:loser}] at {the}{subject}[, {data:odds}]"
            + "[, at a cost of {data:losses} dead].]"
            + "[{not:victor}{cap}was at {the}{subject}, which {object} won"
            + "[, at a cost of {data:losses} dead].]");
        SetKeyedSelf(EventKind.BattleFought, "commanded",
            "[{as:victor}{cap}commanded the host that carried {the}{subject}[ against {data:loser}]"
            + "[, {data:odds}][, at a cost of {data:losses} dead].]"
            + "[{not:victor}{cap}commanded at {the}{subject}, which {object} won"
            + "[, at a cost of {data:losses} dead].]");
        SetKeyedSelf(EventKind.BattleFought, "fought",
            "[{as:victor}{cap}fought at {the}{subject} and carried it"
            + "[, at a cost of {data:losses} dead].]"
            + "[{not:victor}{cap}fought at {the}{subject}, which {object} won"
            + "[, at a cost of {data:losses} dead].]");
        // A besieged townsman never took the field, so this line never says so — it says what
        // actually happened to them, which was staying inside the walls.
        SetKeyedSelf(EventKind.BattleFought, "enduredsiege",
            "[{as:victor}{cap}endured {the}{subject} and saw it relieved"
            + "[, at a cost of {data:losses} dead].]"
            + "[{not:victor}{cap}endured {the}{subject}, which {object} won"
            + "[, at a cost of {data:losses} dead].]");
        SetSelf(EventKind.SiegeBegan,
            "[{self:extra}{the}{subject} began against {location}.]");
        SetSelf(EventKind.SiegeLifted,
            "[{self:extra}{the}{subject} was lifted[, {data:cause}].]");
        SetSelf(EventKind.PracticeArrived,
            "[{self:object}{cap}brought the {data:craft}'s trade to {subject}[ from {data:from}]"
            + "[, the first town of {extra:civ} to know it].]");
        SetSelf(EventKind.DeathbedAttended,
            "[{self:subject}{cap}was attended at the last by the apothecaries of {location}[, {object} among them].]"
            + "[{self:object}{cap}attended {subject} at the last, in {location}.]");
        SetSelf(EventKind.PlagueAttended,
            "[{self:object}{cap}tended the sick of {subject} when {the}{data:name} came.]");
        SetSelf(EventKind.SettlementSacked,
            "[{as:captain}{cap}sacked {subject}[, losing {data:lost} people].]"
            + "[{not:captain}{self:extra}{cap}was in {subject} when it was sacked by {object}"
            + "[, losing {data:lost} people].]");
        SetSelf(EventKind.SettlementOccupied,
            "[{as:captain}{cap}took {subject} and held it under arms.]");
        SetSelf(EventKind.WarEnded,
            "[{self:extra}{the}{subject} ended[ after {data:years}][, {data:outcome}][ for {object}].]");
        SetSelf(EventKind.ReligionFounded,
            "[{self:object}{cap}first preached {the}{subject}[ at {location}].]");
        SetSelf(EventKind.StateFaithChanged,
            "[{as:ruler}{cap}took {the}{object} as the faith of {subject}.]");
        SetSelf(EventKind.ArtifactCreated,
            "[{self:object}{cap}had {subject} made[ at {location}].]"
            + "[{self:extra}{cap}came into {subject}[ at {location}].]");
        SetKeyedSelf(EventKind.ArtifactCreated, "written",
            "[{self:object}{cap}had {subject} written[ at {location}][ by {data:maker}].]"
            + "[{self:extra}{cap}wrote {subject}[ at {location}][ for {object}].]");
        SetSelf(EventKind.ArtifactTaken,
            "[{self:extra}{cap}took {subject}[ to {location}].]");
        SetSelf(EventKind.ArtifactClaimed,
            "[{self:extra}{cap}received {subject}[ at {location}][ as a term of peace].]");
        SetSelf(EventKind.ArtifactGiven,
            "[{self:object}{cap}received {subject}[ at {location}][, {data:manner}].]"
            + "[{self:extra}{subject} passed from {them:self}[ to {object}][ at {location}][, {data:manner}].]");
        SetSelf(EventKind.ArtifactFound,
            "[{self:object}{cap}found {subject}[ at {location}].]");
        SetSelf(EventKind.ArtifactRecovered,
            "[{self:object}{cap}recovered {subject}[ at {location}].]");
        SetKeyedSelf(EventKind.ArtifactRecovered, "copy",
            "[{self:object}{cap}recovered a copy of {subject}[ at {location}].]");
        SetSelf(EventKind.ArtifactRevised,
            "[{self:object}{cap}had {subject} continued[ at {location}].]");
        SetSelf(EventKind.DisasterStruck,
            "[{self:extra}{cap}was caught in {data:kind} at {subject}[, which lost {data:lost} people].]");
        SetSelf(EventKind.RevoltBroke,
            "[{as:leader}{cap}led {subject} in revolt against {object}[, {data:cause}].]");
        SetSelf(EventKind.RevoltSeceded,
            "[{as:ruler}{cap}broke {subject} from {object} and rose as {location}[, {data:cause}].]");
        SetSelf(EventKind.RevoltUsurped,
            "Took the throne of {object} after the rising in {subject}"
            + "[, {data:how}][, at a cost of {data:lost} dead].");

        return map;
    }

    /// <summary>The template table, keyed by <see cref="EventKind"/> name, <c>Kind.self</c>, and variants.</summary>
    public static DetMap<string, string> Templates => TemplatesByKind;

    public static string TemplateFor(EventKind kind) =>
        TemplatesByKind.TryGetValue(kind.ToString(), out string? template)
            ? template!
            : TemplatesByKind[EventKind.Unknown.ToString()];

    /// <summary>The wording a figure's page uses, or the world line if none was written.</summary>
    public static string TemplateFor(EventKind kind, EntityId viewpoint)
    {
        if (!viewpoint.IsNone && viewpoint.Kind == EntityKind.Figure
            && TemplatesByKind.TryGetValue(kind.ToString() + SelfKeySuffix, out string? self)
            && self is not null)
        {
            return self;
        }

        return TemplateFor(kind);
    }

    /// <summary>
    /// The template the engine selected for this event: a role the caller supplied, a factual
    /// <c>voice</c> key, a numbered variant mixed from the event id, a <c>.self</c> line, or the
    /// world wording.
    /// </summary>
    /// <param name="role">
    /// How this viewpoint stood at the event, when that is not a fact the event itself carries.
    /// A <see cref="HistoryEngine.Entities.CampaignRole"/>, lowercased with no separators
    /// (<c>"enduredsiege"</c>) — one <see cref="HistoryEngine.Entities.HistoryEvent"/> is read by a
    /// commander, a soldier and a besieged townsman alike, so unlike <c>voice</c> this cannot live
    /// in the event's own data without three figures disagreeing about what it says. The caller
    /// already knows the role from the figure's own <c>CampaignMemory</c>, so it is passed rather
    /// than guessed at from names in the data the way <c>{as:victor}</c> does.
    /// </param>
    public static string TemplateFor(HistoryEvent entry, EntityId viewpoint = default, string? role = null)
    {
        string kind = entry.Kind.ToString();
        string? voice = entry.DataValue(VoiceDataKey);
        bool self = !viewpoint.IsNone && viewpoint.Kind == EntityKind.Figure;

        if (self && !string.IsNullOrEmpty(role)
            && TryTemplate(kind + "." + role + SelfKeySuffix, out string? roleSelf))
        {
            return roleSelf;
        }

        if (!string.IsNullOrEmpty(voice) && self
            && TemplatesByKind.ContainsKey(kind + "." + voice + SelfKeySuffix))
        {
            return Variant(entry.Id, NumberedKeys(kind + "." + voice, SelfKeySuffix));
        }

        if (self && TemplatesByKind.ContainsKey(kind + SelfKeySuffix))
        {
            return Variant(entry.Id, NumberedKeys(kind, SelfKeySuffix));
        }

        if (!string.IsNullOrEmpty(voice) && TemplatesByKind.ContainsKey(kind + "." + voice))
        {
            return Variant(entry.Id, NumberedKeys(kind + "." + voice, string.Empty));
        }

        IReadOnlyList<string> keys = NumberedKeys(kind, string.Empty);
        if (keys.Count > 1)
        {
            return Variant(entry.Id, keys);
        }

        return TemplateFor(entry.Kind);
    }

    /// <summary>One of a family of wordings, chosen by event id so engine and viewer agree.</summary>
    private static string Variant(int eventId, IReadOnlyList<string> keys) =>
        TemplatesByKind[keys[VariantIndex(eventId, keys.Count)]];

    /// <summary>Every kind with no template. Should always be empty — asserted by <c>NarrationTests</c>.</summary>
    public static IReadOnlyList<EventKind> MissingTemplates()
    {
        var missing = new List<EventKind>();

        foreach (EventKind kind in Enum.GetValues(typeof(EventKind)))
        {
            if (!TemplatesByKind.ContainsKey(kind.ToString()))
            {
                missing.Add(kind);
            }
        }

        return missing;
    }

    /// <summary>
    /// Renders an event to prose. The engine-side twin of what the viewer does, used for CLI
    /// output and for tests that assert a history reads correctly.
    /// </summary>
    /// <param name="viewpoint">
    /// The figure whose chronicle is being read. Selects the <c>.self</c> template and resolves
    /// <c>{self}</c>, <c>{other}</c> and the role tests.
    /// </param>
    /// <param name="role">See <see cref="TemplateFor(HistoryEvent, EntityId, string?)"/>.</param>
    public static string Render(
        HistoryEvent entry,
        Func<EntityId, string> nameOf,
        EntityId viewpoint = default,
        Func<EntityId, Sex?>? sexOf = null,
        string? role = null)
    {
        string template = TemplateFor(entry, viewpoint, role);
        string prose = RenderTemplate(template, entry, nameOf, viewpoint, sexOf);

        // A role-gated .self template can drop every segment for a witness it does not cover.
        if (prose.Length == 0 && !viewpoint.IsNone)
        {
            prose = RenderTemplate(TemplateFor(entry), entry, nameOf, viewpoint, sexOf);
        }

        return prose;
    }

    /// <summary>
    /// Renders one template against one event. Internal so the grammar itself can be tested
    /// without going through a kind that happens to use the construct under test.
    /// </summary>
    internal static string RenderTemplate(
        string template,
        HistoryEvent entry,
        Func<EntityId, string> nameOf,
        EntityId viewpoint = default,
        Func<EntityId, Sex?>? sexOf = null)
    {
        var ctx = new RenderCtx(entry, nameOf, viewpoint, sexOf);
        var result = new StringBuilder(template.Length + 32);
        Walk(template, ctx, optional: false, result);
        return Finish(result.ToString());
    }

    /// <summary>
    /// Which numbered variant an event id selects. Shared with the viewer via
    /// <see cref="VariantMix"/>; tests check both sides pick the same line.
    /// </summary>
    internal static int VariantIndex(int eventId, int count)
    {
        if (count <= 1) return 0;

        unchecked
        {
            return (int)(((uint)eventId * VariantMix) % (uint)count);
        }
    }

    private readonly record struct RenderCtx(
        HistoryEvent Entry,
        Func<EntityId, string> NameOf,
        EntityId Viewpoint,
        Func<EntityId, Sex?>? SexOf);

    private const char CapMark = '\u0001';
    private const char AMark = '\u0002';
    private const char TheMark = '\u0003';

    private static bool Walk(string template, RenderCtx ctx, bool optional, StringBuilder output)
    {
        int i = 0;
        while (i < template.Length)
        {
            char c = template[i];

            if (c == '[')
            {
                int close = FindSegmentEnd(template, i);
                if (close < 0)
                {
                    output.Append(template, i, template.Length - i);
                    break;
                }

                string inner = template.Substring(i + 1, close - i - 1);
                var nested = new StringBuilder(inner.Length + 16);
                if (Walk(inner, ctx, optional: true, nested))
                {
                    output.Append(nested);
                }

                i = close + 1;
                continue;
            }

            if (c == '{')
            {
                int close = template.IndexOf('}', i);
                if (close < 0)
                {
                    output.Append(template, i, template.Length - i);
                    break;
                }

                string? value = Resolve(template.Substring(i + 1, close - i - 1), ctx);
                if (value is null)
                {
                    if (optional) return false;
                    value = string.Empty;
                }

                output.Append(value);
                i = close + 1;
                continue;
            }

            output.Append(c);
            i++;
        }

        return true;
    }

    private static int FindSegmentEnd(string template, int openIndex)
    {
        int depth = 1;
        for (int i = openIndex + 1; i < template.Length; i++)
        {
            char c = template[i];
            if (c == '[') depth++;
            else if (c == ']')
            {
                depth--;
                if (depth == 0) return i;
            }
        }

        return -1;
    }

    private static string Finish(string raw)
    {
        var output = new StringBuilder(raw.Length);
        bool capNext = false;

        for (int i = 0; i < raw.Length; i++)
        {
            char c = raw[i];
            if (c == CapMark)
            {
                capNext = true;
                continue;
            }

            if (c is AMark or TheMark)
            {
                string word = NextWord(raw, i + 1);
                if (c == TheMark)
                {
                    if (!word.Equals("the", StringComparison.OrdinalIgnoreCase))
                    {
                        AppendCapped(output, "the ", ref capNext);
                    }
                }
                else if (!word.Equals("a", StringComparison.OrdinalIgnoreCase)
                         && !word.Equals("an", StringComparison.OrdinalIgnoreCase))
                {
                    bool an = word.Length > 0 && IsVowel(word[0]);
                    AppendCapped(output, an ? "an " : "a ", ref capNext);
                }

                continue;
            }

            if (capNext)
            {
                if (char.IsWhiteSpace(c))
                {
                    output.Append(c);
                    continue;
                }

                if (char.IsLetter(c))
                {
                    output.Append(char.ToUpperInvariant(c));
                    capNext = false;
                    continue;
                }

                capNext = false;
            }

            output.Append(c);
        }

        string text = output.ToString().Trim();
        if (text.Length >= 2
            && char.IsLower(text[0])
            && (text.StartsWith("the ", StringComparison.Ordinal)
                || text.StartsWith("a ", StringComparison.Ordinal)
                || text.StartsWith("an ", StringComparison.Ordinal)))
        {
            text = char.ToUpperInvariant(text[0]) + text.Substring(1);
        }

        return text;
    }

    private static void AppendCapped(StringBuilder output, string text, ref bool capNext)
    {
        if (text.Length == 0) return;

        if (capNext && char.IsLetter(text[0]))
        {
            output.Append(char.ToUpperInvariant(text[0]));
            output.Append(text, 1, text.Length - 1);
            capNext = false;
            return;
        }

        output.Append(text);
    }

    private static string NextWord(string text, int start)
    {
        int i = start;
        while (i < text.Length)
        {
            char c = text[i];
            if (c is CapMark or AMark or TheMark || char.IsWhiteSpace(c))
            {
                i++;
                continue;
            }

            break;
        }

        int from = i;
        while (i < text.Length)
        {
            char c = text[i];
            if (c is CapMark or AMark or TheMark || char.IsWhiteSpace(c)) break;
            i++;
        }

        return text.Substring(from, i - from);
    }

    private static bool IsVowel(char c) =>
        char.ToLowerInvariant(c) is 'a' or 'e' or 'i' or 'o' or 'u';

    private static string? Resolve(string token, RenderCtx ctx)
    {
        HistoryEvent entry = ctx.Entry;
        Func<EntityId, string> nameOf = ctx.NameOf;
        EntityId viewpoint = ctx.Viewpoint;

        if (token is "cap") return CapMark.ToString();
        if (token is "a" or "an") return AMark.ToString();
        if (token is "the") return TheMark.ToString();

        if (token.StartsWith("data:", StringComparison.Ordinal))
        {
            string? value = entry.DataValue(token.Substring(5));
            return string.IsNullOrEmpty(value) ? null : value;
        }

        if (token.StartsWith("extra:", StringComparison.Ordinal))
        {
            EntityId found = FirstExtraOfKind(entry, token.Substring(6));
            return found.IsNone ? null : nameOf(found);
        }

        if (token.StartsWith("as:", StringComparison.Ordinal))
        {
            if (viewpoint.IsNone) return null;
            string? named = entry.DataValue(token.Substring(3));
            return named == nameOf(viewpoint) ? string.Empty : null;
        }

        if (token.StartsWith("not:", StringComparison.Ordinal))
        {
            if (viewpoint.IsNone) return null;
            string? named = entry.DataValue(token.Substring(4));
            return named == nameOf(viewpoint) ? null : string.Empty;
        }

        if (token.StartsWith("self:", StringComparison.Ordinal))
        {
            if (viewpoint.IsNone) return null;

            return token.Substring(5) switch
            {
                "subject" => viewpoint == entry.Subject ? string.Empty : null,
                "object" => viewpoint == entry.Object ? string.Empty : null,
                "location" => viewpoint == entry.Location ? string.Empty : null,
                "extra" => Mentions(entry, viewpoint) ? string.Empty : null,
                _ => null,
            };
        }

        if (token.StartsWith("they:", StringComparison.Ordinal)
            || token.StartsWith("them:", StringComparison.Ordinal)
            || token.StartsWith("their:", StringComparison.Ordinal))
        {
            int colon = token.IndexOf(':');
            EntityId id = SlotId(token.Substring(colon + 1), entry, viewpoint);
            if (id.IsNone) return null;

            Sex? sex = ctx.SexOf?.Invoke(id);
            return Pronoun(token.Substring(0, colon), sex);
        }

        EntityId namedId = SlotId(token, entry, viewpoint);
        return namedId.IsNone ? null : nameOf(namedId);
    }

    private static string Pronoun(string form, Sex? sex)
    {
        bool female = sex == Sex.Female;
        bool male = sex == Sex.Male;

        return form switch
        {
            "they" => female ? "she" : male ? "he" : "they",
            "them" => female ? "her" : male ? "him" : "them",
            "their" => female ? "her" : male ? "his" : "their",
            _ => "they",
        };
    }

    private static EntityId SlotId(string slot, HistoryEvent entry, EntityId viewpoint) =>
        slot switch
        {
            "subject" => entry.Subject,
            "object" => entry.Object,
            "location" => entry.Location,
            "self" => viewpoint,
            "other" => OtherFigure(entry, viewpoint),
            "extra" => FirstExtraFigure(entry),
            _ => EntityId.None,
        };

    private static bool TryTemplate(string key, out string template)
    {
        if (TemplatesByKind.TryGetValue(key, out string? found) && found is not null)
        {
            template = found;
            return true;
        }

        template = string.Empty;
        return false;
    }

    private static List<string> NumberedKeys(string kind, string suffix)
    {
        var keys = new List<string>();
        string primary = kind + suffix;
        if (TemplatesByKind.ContainsKey(primary)) keys.Add(primary);

        for (int n = 1; ; n++)
        {
            string key = kind + "." + n.ToString(CultureInfo.InvariantCulture) + suffix;
            if (!TemplatesByKind.ContainsKey(key)) break;
            keys.Add(key);
        }

        return keys;
    }

    /// <summary>The first entity of the given short kind prefix among an event's extra ids.</summary>
    /// <remarks>
    /// First rather than only, because an event may be indexed under several of a kind and a
    /// template asking for one wants the one the recorder put there first. Order in
    /// <see cref="HistoryEvent.Extra"/> is fixed by the system that wrote the event, so this is
    /// as deterministic as the list itself.
    /// </remarks>
    private static EntityId FirstExtraOfKind(HistoryEvent entry, string prefix)
    {
        if (entry.Extra is null) return EntityId.None;
        if (!EntityKindExtensions.TryParsePrefix(prefix, out EntityKind kind)) return EntityId.None;

        for (int i = 0; i < entry.Extra.Count; i++)
        {
            if (entry.Extra[i].Kind == kind) return entry.Extra[i];
        }

        return EntityId.None;
    }

    private static EntityId FirstExtraFigure(HistoryEvent entry)
    {
        if (entry.Extra is null) return EntityId.None;

        for (int i = 0; i < entry.Extra.Count; i++)
        {
            if (entry.Extra[i].Kind == EntityKind.Figure) return entry.Extra[i];
        }

        return EntityId.None;
    }

    private static bool Mentions(HistoryEvent entry, EntityId id)
    {
        if (entry.Extra is null) return false;

        for (int i = 0; i < entry.Extra.Count; i++)
        {
            if (entry.Extra[i] == id) return true;
        }

        return false;
    }

    private static EntityId OtherFigure(HistoryEvent entry, EntityId self)
    {
        if (self.IsNone) return EntityId.None;

        if (!entry.Subject.IsNone
            && entry.Subject.Kind == EntityKind.Figure
            && entry.Subject != self)
        {
            return entry.Subject;
        }

        if (!entry.Object.IsNone
            && entry.Object.Kind == EntityKind.Figure
            && entry.Object != self)
        {
            return entry.Object;
        }

        return EntityId.None;
    }
}
