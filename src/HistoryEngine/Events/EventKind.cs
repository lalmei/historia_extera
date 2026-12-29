namespace HistoryEngine.Events;

/// <summary>
/// Every kind of thing that can happen.
/// </summary>
/// <remarks>
/// Numbered in blocks of one hundred per system, with the gaps left deliberately. These
/// values are part of the export format, so they must never be renumbered — blocks mean a
/// new war event can be added in Milestone 6 without disturbing anything already written to
/// a world file.
///
/// <para>Adding a kind requires a matching entry in <see cref="Narration"/>, which
/// <c>NarrationTests</c> enforces. That is the only place the viewer needs to learn about
/// it: templates ship inside the export, so a new event kind renders in the viewer with no
/// viewer change at all.</para>
/// </remarks>
public enum EventKind
{
    Unknown = 0,

    // ---- World (000) ----
    WorldCreated = 1,

    // ---- Civilizations (100) ----
    CivilizationFounded = 100,
    CivilizationFell = 101,
    CapitalMoved = 102,

    // ---- Settlements (200) ----
    SettlementFounded = 200,
    SettlementPromoted = 201,
    SettlementDeclined = 202,
    SettlementAbandoned = 203,
    SettlementFortified = 204,
    SettlementSpecialized = 205,
    SettlementFamine = 206,

    /// <summary>
    /// A town came to hold a learned craft (#251): from its founding, or brought by the craftsman
    /// in <c>object</c>, who had lived at <c>data:from</c>.
    /// </summary>
    PracticeArrived = 207,

    /// <summary>
    /// A town stopped holding a learned craft, and <c>data:cause</c> says why. The holding it ends
    /// stays on the settlement, so this is never confused with a town that had nothing to lose.
    /// </summary>
    PracticeLost = 208,

    // ---- Figures (300) ----
    FigureBorn = 300,
    FigureDied = 301,
    RulerCrowned = 302,
    RulerDeposed = 303,
    FigureMarried = 304,
    RulerTermEnded = 305,
    RegencyBegan = 306,
    RegencyEnded = 307,
    SuccessionDisputed = 308,
    RulerAbdicated = 309,

    // ---- Dynasties (310, within the figures block) ----
    DynastyFounded = 310,
    DynastyEnded = 311,
    DynastyAscended = 312,

    // ---- Offices (320, within the figures block) ----
    // Only the decisions are recorded. A holder's death already has an event, and an appointment
    // lapsing with the reign that made it carries nothing the next grant does not — recording
    // both ends of every office roughly doubles what the appointment system writes to say nothing.
    OfficeGranted = 320,
    OfficeRevoked = 321,

    /// <summary>
    /// A recorded person took a trade. Children of a house, and consorts raised into the
    /// record already grown; a notable appointed from the population is covered by the grant.
    /// </summary>
    OccupationTaken = 322,

    /// <summary>A recorded person travelled and was expected home again.</summary>
    JourneyMade = 323,

    /// <summary>
    /// A journey went wrong: robbed, turned back, or ended in a death away from home.
    /// </summary>
    /// <remarks>
    /// Separate from the journey itself rather than a field on it, because this is the half a
    /// reader came for. <see cref="JourneyMade"/> is an itinerary and stays Routine; this is an
    /// event on the road and stands on the spine with the rest of the year's violence.
    /// </remarks>
    JourneyWaylaid = 324,

    /// <summary>A named participant carried a wound away from an engagement.</summary>
    FigureWounded = 325,

    UndertakingStarted = 326,
    UndertakingCompleted = 327,
    UndertakingFailed = 328,

    ConspiratorJoined = 329,
    ConspiracyExposed = 330,

    /// <summary>Two named people fell out over something the chronicle already recorded.</summary>
    /// <remarks>
    /// Routine on its own. A quarrel opening is a fact about two people rather than about the
    /// realm, and a timeline that carried every one of them on the spine would bury the year's
    /// actual violence under courtiers not speaking to each other.
    /// </remarks>
    DisputeOpened = 331,

    /// <summary>A quarrel was carried a rung further into the open.</summary>
    DisputeEscalated = 332,

    /// <summary>A quarrel ended without blood: withdrawn, forgiven, or judged.</summary>
    DisputeSettled = 333,

    /// <summary>The two met over it, and the meeting decided it.</summary>
    DuelFought = 334,

    /// <summary>
    /// A recorded person wrote down a comet the sky actually returned that year.
    /// </summary>
    /// <remarks>
    /// Routine unless the comet was a great one. It is a fact about a person and their register
    /// rather than about the realm, and most of the value is that the register exists at all —
    /// but a great comet is the sort of thing a chronicle still mentions a century later, and the
    /// spine is where a reader would expect to find it.
    /// </remarks>
    ApparitionRecorded = 335,

    /// <summary>Somebody said what a light in the sky was, and sometimes when it would return.</summary>
    /// <remarks>
    /// Notable when it names a year, because that is a claim the world can answer and a reader will
    /// want to be there when it does. Routine when it only explains.
    /// </remarks>
    SkyClaimMade = 336,

    /// <summary>The comet came back in the year somebody said it would.</summary>
    SkyClaimConfirmed = 337,

    /// <summary>It did not.</summary>
    SkyClaimRefuted = 338,

    /// <summary>
    /// A reading reached a realm that did not have it, in a book somebody copied there.
    /// </summary>
    /// <remarks>
    /// Routine on purpose. A copy arriving is ordinary work and there are more of these than of
    /// anything else knowledge does; what a reader wants at Notable is the argument and its end.
    /// </remarks>
    ClaimCarried = 706,

    /// <summary>
    /// A realm stopped holding a reading, because the last thing carrying it there is gone.
    /// </summary>
    /// <remarks>
    /// Notable. A world that knew something and does not any more is one of the few things a
    /// chronicle can say that a tech tree cannot.
    /// </remarks>
    ClaimLost = 707,

    /// <summary>
    /// A conspiracy moved against the person it named, and missed.
    /// </summary>
    /// <remarks>
    /// The one plot ending that is neither a discovery nor a death: the attempt itself is what
    /// made it public. Notable, because a court that survived one is a court whose next decade
    /// reads differently.
    /// </remarks>
    ConspiracyAttempted = 339,

    /// <summary>An adult took responsibility for a recorded child whose parents were unavailable.</summary>
    GuardianAssigned = 340,

    /// <summary>A guardianship ended at majority or at the death of either person.</summary>
    GuardianshipEnded = 341,

    /// <summary>A recorded person changed where they live.</summary>
    /// <remarks>
    /// Routine for the ordinary household move and Notable only where an office or a throne caused
    /// it. The engine moves people often enough that putting every removal on the spine would give
    /// a reader a timeline of house-moves; what the reader wants is the governor going out to his
    /// province, and the ordinary ones are what make a life page answerable rather than a headline.
    /// </remarks>
    FigureMoved = 342,

    /// <summary>
    /// A soldier was raised a rung in their realm's army.
    /// </summary>
    /// <remarks>
    /// Routine below a captaincy. Everyone who ever takes to arms reaches the lower rungs, and a
    /// spine carrying all of them would bury a year's war under its own recruitment; a captaincy
    /// is a decision a realm made about a person, and reads as one.
    /// </remarks>
    RankGranted = 343,

    /// <summary>
    /// Two named people came to know each other.
    /// </summary>
    /// <remarks>
    /// Routine, and the most routine thing this engine writes. It is on the record at all because
    /// it is the bottom rung of a ladder whose top rungs are not routine, and a friendship that
    /// appeared at its third rung with no beginning would be exactly the disconnected flavour the
    /// life model exists to avoid.
    /// </remarks>
    AcquaintanceFormed = 344,

    /// <summary>A friendship was carried a rung further: a good turn done, or a confidence kept.</summary>
    AffinityDeepened = 345,

    /// <summary>A friendship ended without anybody turning: it cooled, or distance took it.</summary>
    AffinityEnded = 346,

    /// <summary>
    /// One friend turned on the other.
    /// </summary>
    /// <remarks>
    /// Notable, unlike every other rung of the ladder. A betrayal is the one thing on it that a
    /// court remembers, and it is the event the rest of the ladder exists to make possible.
    /// </remarks>
    FriendshipBetrayed = 347,

    /// <summary>
    /// A post went to somebody else, and the person who had a claim on it minded.
    /// </summary>
    /// <remarks>
    /// Routine, and only written where it landed. An appointment passes over every eligible
    /// courtier in the realm and almost all of them take it; this is the one who did not, and it
    /// exists as an event because it is the only wrong the engine records between two people of
    /// the same standing — which is what a quarrel or a betrayal between equals needs.
    /// </remarks>
    OfficePassedOver = 348,

    /// <summary>
    /// One of a married pair turned on the other.
    /// </summary>
    /// <remarks>
    /// Notable, and the rarest thing on the ladder. A spouse holds the most trust and the most
    /// access anybody in this model has, so a marriage turned on is both the hardest betrayal to
    /// reach and the one a chronicle would still be repeating a century later. It does not end the
    /// marriage: there is no divorce here, and the two remain married with one of them holding an
    /// enmity toward the other.
    /// </remarks>
    SpouseBetrayed = 349,

    /// <summary>
    /// A guildsman took up a particular trade.
    /// </summary>
    /// <remarks>
    /// Routine, and beside <see cref="OccupationTaken"/> rather than replacing it: the occupation
    /// says they entered a guild, and this says which craft the guild was of. Written only where a
    /// craft was actually decided, so a guildsman in a town that can support no trade leaves the
    /// first record and not this one.
    /// </remarks>
    CraftTaken = 350,

    /// <summary>Somebody reached a new standing inside their trade.</summary>
    /// <remarks>
    /// <para>Written for a freedom and for an admission, and never for the binding: entering a
    /// trade is already <see cref="CraftTaken"/>, and the apprenticeship <em>is</em> that entry —
    /// a second line in the same year saying the same thing is the duplication the office model
    /// already refuses for consorts.</para>
    ///
    /// <para>A freedom is Routine, because everyone who serves a term reaches it. An admission to
    /// mastery is Notable: it is a decision a company made about a person, it is what entitles him
    /// to be named on the work, and most men who enter a trade never see one.</para>
    /// </remarks>
    CraftAdvanced = 351,

    /// <summary>Posterity's byname for someone just buried: the Conqueror, the Pious, the Child.</summary>
    /// <remarks>Written in the year of the death, after it, and only when the record earns one —
    /// see <c>Epithets</c>.</remarks>
    EpithetEarned = 352,

    /// <summary>A ruler adopted the person who is to follow them.</summary>
    /// <remarks>Subject is the ruler, object the heir, location the capital, the realm in the
    /// extras. Only under <see cref="Entities.SuccessionLaw.Adoptive"/>.</remarks>
    HeirAdopted = 353,

    /// <summary>A master mason named on a built work raised this year: walls, or a great house (#257).</summary>
    /// <remarks>
    /// Subject is the master, object the work (the walled town, or the holy site), location the
    /// town it stands in; a master called from elsewhere carries his home town in the extras.
    /// One line per master, in the year the work went up — see <c>Masons</c>. Block 360–364 is
    /// the timber and stone crafts' (#257, #258, #268).
    /// </remarks>
    WorkRaised = 360,

    /// <summary>A town's apothecaries were at the bedside of a notable death in it (#274).</summary>
    /// <remarks>
    /// <para>Written after the death and never before it, and nothing reads it: the apothecary
    /// changes who was present and what was written down, not who lived. Subject is the dead,
    /// object the recorded apothecary of the town who attended, where the record has one, and
    /// location the town.</para>
    ///
    /// <para>Routine, beside a death that is itself Notable: the line belongs on the pages of the
    /// dead, the town and the apothecary, not on the spine a second time.</para>
    /// </remarks>
    DeathbedAttended = 380,

    /// <summary>A plague reached a town that keeps apothecaries, and they were named (#274).</summary>
    /// <remarks>
    /// Written beside the plague's arrival (or its outbreak, in the town where it began), after
    /// the toll is already taken. Subject is the town, object the recorded apothecary who tended
    /// the sick there, where the record has one. Routine, for the reason
    /// <see cref="DeathbedAttended"/> is.
    /// </remarks>
    PlagueAttended = 381,

    // ---- Territory (400) ----
    // Claims are written so ownership can be replayed year by year; they are marked Routine
    // so the timeline is not a run of "extended its reach". Cessions and releases stay on
    // the spine — those are the transfers a reader comes for.
    RegionClaimed = 400,
    RegionCeded = 401,
    RegionReleased = 402,

    // ---- Diplomacy and war (500) ----
    AllianceFormed = 500,
    AllianceBroken = 501,
    WarDeclared = 502,
    WarJoined = 503,
    BattleFought = 504,
    SettlementSacked = 505,
    WarEnded = 506,
    SiegeBegan = 507,
    SiegeLifted = 508,

    // A storming and the peace that undoes it. Both are recorded because an occupation is a state
    // the world is in for years at a time — it decides what the war can attack next and what the
    // treaty has to settle — and a state whose beginning is written but whose end is not leaves a
    // reader with towns that are still occupied centuries after the war that took them.
    SettlementOccupied = 509,
    SettlementRestored = 510,

    // ---- Religion (600) ----
    ReligionFounded = 600,
    ReligionAdopted = 601,
    ReligionSchism = 602,
    ReligionFaded = 603,
    StateFaithChanged = 604,
    HolySiteFounded = 605,

    // ---- Houses of letters (610) ----
    // The loss is one line for the house and every work lost with it, which its extra ids name.
    HouseOfLettersFounded = 610,
    HouseOfLettersLost = 611,

    /// <summary>A scribe was given a place in a house: its keeper, a master or its rector (#242).</summary>
    /// <remarks>Subject is the scribe, object the house. The two rungs below a post write nothing.</remarks>
    LettersPostGranted = 612,

    /// <summary>A post in a house ended while its holder lived: the house went, or they did.</summary>
    LettersPostLost = 613,

    // ---- Artifacts (620) ----
    ArtifactCreated = 620,
    ArtifactTaken = 621,
    ArtifactLost = 622,
    ArtifactCopied = 623,
    ArtifactClaimed = 624,
    ArtifactGiven = 625,
    ArtifactFound = 626,
    ArtifactDestroyed = 627,
    ArtifactRecovered = 628,
    ArtifactRevised = 629,
    ArtifactCopyLost = 630,

    // ---- Plague (640) ----
    PlagueBegan = 640,
    PlagueSpread = 641,
    PlagueEnded = 642,

    // ---- Disasters (660) ----
    DisasterStruck = 660,

    // ---- Trade routes (680) ----
    TradeRouteOpened = 680,
    TradeRouteFlourished = 681,
    TradeRouteDeclined = 682,
    TradeRouteClosed = 683,

    // Construction, not commerce: the link already existed and carried enough for long enough
    // that somebody spent on the ground under it.
    RoadBuilt = 684,
    RoadPaved = 685,

    // ---- Unrest (700) ----
    // Grievance a realm has carried without answering it turns, in stages, into lawlessness and
    // then into revolt. Brigandage is the standing condition; a rising then either is put down,
    // defects, throws off a garrison, breaks away as a realm of its own, or a governor takes the
    // throne. Usurpation and secession are separate endings of the same pressure, not one rising
    // with three interchangeable outcomes.
    BrigandageWorsened = 700,
    RevoltBroke = 701,
    RevoltCrushed = 702,
    RevoltPrevailed = 703,
    RevoltSeceded = 704,
    RevoltUsurped = 705,

    // ---- Written histories (720) ----
    /// <summary>Something an author wrote of their own people, in their own words.</summary>
    HistoryWritten = 720,

    /// <summary>The day the author ends the world, in their own words.</summary>
    WorldEnded = 721,

    /// <summary>Somebody who did not die that day, and what is known of them.</summary>
    FigureOutlived = 722,

    // ---- The early centuries (730) ----
    // What happens to those who live where no realm does yet. They have no names of their own, so
    // every one of these is about a region.
    EarlyMeetingBegan = 730,
    EarlyMeetingEnded = 731,
    EarlyMonumentRaised = 732,
    EarlyQuarrel = 733,

    /// <summary>From one region, the object, to another.</summary>
    EarlyMigration = 734,

    EarlyHardship = 735,

    /// <summary>A group died out.</summary>
    EarlyPeopleLost = 736,

    // ---- Land (740), with WorldFeatures.Land ----
    /// <summary>A town's fields have been worked past what they can bear.</summary>
    FieldsWornOut = 740,

    /// <summary>The subject is the region, the object the realm, the location the town that did it.</summary>
    LastWoodFelled = 741,

    /// <summary>The wild took back country its people had left.</summary>
    CountryGrownOver = 742,

    // ---- Mines (750), with WorldFeatures.Mines ----
    /// <summary>One seam of several gave out.</summary>
    SeamGaveOut = 750,

    /// <summary>The last known seam gave out.</summary>
    MineWorkedOut = 751,

    SeamFound = 752,

    /// <summary>Prospectors found ore in a region nobody mines, the subject.</summary>
    OreFoundAfar = 753,

    MiningRush = 754,

    // ---- The climate (760) ----
    // Only in worlds with WorldFeatures.Climate. A period has no subject: it is everybody's.
    ClimatePeriodBegan = 760,
    ClimatePeriodEnded = 761,

    /// <summary>An eruption bad enough to spoil the summers after it, everywhere.</summary>
    AshDimmedSun = 762,

    // ---- Herds and fisheries (770) ----
    // Only in worlds with WorldFeatures.Herds.
    MurrainBegan = 770,
    MurrainEnded = 771,

    /// <summary>A town took more fish than its water could give.</summary>
    FisheryFailed = 772,
    FisheryReturned = 773,

    // ---- Markets and coin (780), only with WorldFeatures.Markets ----
    /// <summary>A year in which something everybody needs cost far more than it used to.</summary>
    DearYear = 780,

    /// <summary>A crown put less silver in its coin.</summary>
    CoinDebased = 781,

    /// <summary>A later ruler struck good coin again.</summary>
    CoinReformed = 782,

    /// <summary>A town that had lived on its market lost it.</summary>
    MarketRuined = 783,

    // ---- Vassals and companies for hire (790), only with WorldFeatures.Vassals ----
    /// <summary>The subject swore itself to the object.</summary>
    HomageSworn = 790,

    /// <summary>The subject stopped paying the object.</summary>
    TributeRefused = 791,

    VassalFreed = 792,
    VassalAnnexed = 793,

    /// <summary>At a town, under a captain. The company is named in the data, having no id of its own.</summary>
    CompanyRaised = 794,

    /// <summary>By a realm, for a war.</summary>
    CompanyHired = 795,

    /// <summary>On the roads of a town, after a realm that did not pay it.</summary>
    CompanyTurnedRobber = 796,

    CompanyDisbanded = 797,

    // ---- Learning (810) ----
    TechniqueFound = 810,

    /// <summary>The first town of a realm to know it, which it learned from another.</summary>
    TechniqueReached = 811,

    TechniqueWritten = 812,

    /// <summary>The last town in the world that knew it knows it no more.</summary>
    TechniqueLost = 813,

    /// <summary>Learned again from a treatise.</summary>
    TechniqueRestored = 814,

    // ---- Heresies (820) ----
    HeresyArose = 820,
    HeresyForbidden = 821,
    HeresyTried = 822,

    /// <summary>The faith took the teaching in.</summary>
    HeresyAccepted = 823,

    HeresyEnded = 824,

    // ---- Town fires and foul water (830) ----
    TownBurned = 830,
    TownRebuilt = 831,
    WaterSickened = 832,
    WaterBrought = 833,

    // ---- Omens (840) ----
    OmenSeen = 840,

    /// <summary>A bad year that really was, remembered as a warning.</summary>
    OmenRemembered = 841,

    // ---- Rumours (870) ----
    // Never in the chronicle. Each names the telling of one of its events in one realm, the subject.
    RumourGrown = 870,
    RumourBlamed = 871,
    RumourPunished = 872,
    RumourMisplaced = 873,
    RumourDenied = 874,
    RumourWon = 875,
    RumourBetrayed = 876,
    RumourSurvivors = 877,

    // ---- Hidden groups (880) ----
    /// <summary>What was found in the morning. Who did it is not in the chronicle.</summary>
    NightKilling = 880,
    ThingStolen = 881,
    GoodsSmuggled = 882,
    RisingStirred = 883,

    /// <summary>The first time the chronicle names the group.</summary>
    GroupUncovered = 884,
    GroupTried = 885,

    // ---- Refugees (900) ----
    /// <summary>People of a dead town, to a town (the location) of another realm (the object).</summary>
    RefugeesCrossed = 900,

    /// <summary>A realm, the object, turned away the people of a dead town.</summary>
    RefugeesRefused = 901,

    /// <summary>People of a dead town, to a region (the location) that no realm holds.</summary>
    RefugeesInTheWild = 902,


    // ---- First peoples (910) ----
    // Those of the early centuries (730), with WorldFeatures.FirstPeoples. The subject is a region.
    /// <summary>A group learned a way of others, the object being the town that taught it.</summary>
    EarlyWayLearned = 910,

    /// <summary>A group no longer sows its fields.</summary>
    EarlyWayLost = 911,

    /// <summary>A group went out of the record, away from a realm (the object).</summary>
    EarlyPeopleLeft = 912,

    /// <summary>Several groups joined under a name and a chief, against a realm (the object).</summary>
    EarlyTribeFormed = 913,

    /// <summary>The object is the realm that took its country, if one did.</summary>
    EarlyTribeEnded = 914,

    /// <summary>People of a dead town (the object) went to live with a group.</summary>
    EarlyRefugeesJoined = 915,

    /// <summary>People of a dead town (the object) made a camp of their own.</summary>
    EarlyRefugeesSettled = 916,

    // ---- Contact (920) ----
    // Between those outside the realms and a town (the object), with WorldFeatures.Contact.
    EarlyTradeBegan = 920,

    /// <summary>The town was given up.</summary>
    EarlyTradeEnded = 921,

    EarlyMarriage = 922,

    /// <summary>A group moved into the town.</summary>
    EarlyPeopleSettled = 923,

    // ---- Raids (930) ----
    // Between tribes and realms, with WorldFeatures.Raids.
    /// <summary>A tribe robbed a town (the subject) of a realm (the object).</summary>
    TownRaided = 930,

    RaidBeatenOff = 931,

    /// <summary>A realm sent soldiers after a tribe.</summary>
    TribeHunted = 932,

    /// <summary>A realm pays a tribe to leave a town (the object) alone.</summary>
    TribePaid = 933,

    TribePeace = 934,

    // ---- Working lives, 940 to 959. The subject is always the person. ----

    /// <summary>A merchant grew rich on trade with the object.</summary>
    FortuneMade = 940,

    /// <summary>A merchant was ruined. The extra, if any, is who they owe.</summary>
    FortuneLost = 941,

    DebtPaid = 942,

    DebtUnpaid = 943,

    /// <summary>Two merchants of a town began to trade together.</summary>
    PartnersMade = 944,

    WorkshopOpened = 945,

    WorkshopLost = 946,

    /// <summary>A miner or a fisher lived. The extra, if any, is who saved them.</summary>
    AccidentSurvived = 947,

    /// <summary>A book was carried out of a town in trouble.</summary>
    BookSaved = 948,

    /// <summary>A cleric was given a holy place to keep.</summary>
    HolyPlaceKept = 949,

    ClerkNamed = 950,

    ClerkDismissed = 951,

    /// <summary>A farmer came to fields of their own, or a shepherd to a flock.</summary>
    HoldingGained = 952,

    HoldingLost = 953,

    // ---- Herders on the move (960), with WorldFeatures.Nomads ----

    /// <summary>A community was first seen to live with its herds, between a winter place and a summer pasture.</summary>
    HerdersBegan = 960,

    /// <summary>A pasture was shut to herders by whoever holds it now.</summary>
    PastureClosed = 961,

    PastureFound = 962,

    /// <summary>Herders began to come to a town every year to trade.</summary>
    HerdersAtMarket = 963,

    /// <summary>A hard winter or a drought killed much of a herd.</summary>
    HerdsPerished = 964,

    /// <summary>An army took a winter place while its people were away.</summary>
    HerdersAway = 965,

    /// <summary>A community gave up moving.</summary>
    HerdersSettled = 966,

    /// <summary>Desert herders began to carry goods between two far towns.</summary>
    CaravanBegan = 967,

    CaravanEnded = 968,

    // ---- Seasons that matter (970), with WorldFeatures.HardSeasons ----

    /// <summary>A town came through a failed harvest on what it had put by.</summary>
    StoresHeld = 970,

    /// <summary>A realm had learned to keep stores, or to be ready for a hard winter.</summary>
    WintersLearned = 971,

    /// <summary>A realm was at war while its crops stood in the field.</summary>
    HarvestLeftStanding = 972,

    // ---- Goods that travel (980), with WorldFeatures.MovedGoods ----

    /// <summary>A realm took grain from its villages for its capital.</summary>
    GrainLevied = 980,

    /// <summary>A town had come to eat more from the roads than from its own country.</summary>
    FedByRoads = 981,

    /// <summary>A town sent its stores to one that was starving. Needs <c>HardSeasons</c> too.</summary>
    StoresSent = 982,

    // ---- Births and deaths (990), with WorldFeatures.BirthsAndDeaths ----

    /// <summary>A town reached a thousand people, and arrivals had done more for it than births.</summary>
    GrewByArrivals = 990,

    // ---- Hordes (1000), with WorldFeatures.Hordes ----

    /// <summary>A chief united several communities of herders.</summary>
    HordeGathered = 1000,

    /// <summary>A horde followed a new chief after the death of the last.</summary>
    HordeChiefFollowed = 1001,

    /// <summary>A horde came to a town, and plundered it or was beaten off.</summary>
    HordeStruck = 1002,

    /// <summary>A realm paid a horde to be left alone.</summary>
    HordePaid = 1003,

    /// <summary>A horde broke up.</summary>
    HordeEnded = 1004,
}
