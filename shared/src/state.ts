/**
 * Room / Player / Round state as seen by clients (server broadcasts it in `room_state`).
 * Defined as arktype schemas so clients can validate; TS types are inferred.
 */
import { type } from "arktype";
import { AVATAR_IDS } from "./avatars";
import { FESTIVE_MAX, NAME_MAX, ROOM_CODE_LENGTH } from "./rules";
import { WORD_IDS } from "./words";

export const WordIdSchema = type.enumerated(...WORD_IDS);
export const AvatarIdSchema = type.enumerated(...AVATAR_IDS);
/** `ROOM_CODE_LENGTH` uppercase letters. */
export const RoomCodeSchema = type(new RegExp(`^[A-Z]{${ROOM_CODE_LENGTH}}$`));
/** Trimmed-by-client name, 1–`NAME_MAX` chars. */
export const PlayerNameSchema = type(`0 < string <= ${NAME_MAX}` as const);

/** One Jev judgement of a Player's drawing, as shown to clients. */
export const GuessSchema = type({
	topWordId: WordIdSchema,
	topProbability: "0 <= number <= 1",
	/** Probability Jev gave the round's correct Word. */
	correctProbability: "0 <= number <= 1",
	textProbability: "0 <= number <= 1",
	festive: `0 <= number.integer <= ${FESTIVE_MAX}` as const,
	/** Text detected (≥ TEXT_THRESHOLD): guess did not count. */
	textSeen: "boolean",
	/** Epoch ms. */
	at: "number",
});
export type Guess = typeof GuessSchema.infer;

export const PlayerSchema = type({
	id: "string",
	name: PlayerNameSchema,
	avatarId: AvatarIdSchema,
	connected: "boolean",
	/** Late joiner: watches until the next round starts. */
	waiting: "boolean",
	/** Total points this game. */
	score: "number",
	/** Naughty flashes this round. */
	naughtyCount: "number",
	/** Latest good Jev answer this round (kept on failure). */
	lastGuess: GuessSchema.or("null"),
});
export type Player = typeof PlayerSchema.infer;

export const RoundSchema = type({
	/** 1-based. */
	number: "number.integer >= 1",
	wordId: WordIdSchema,
	/** `countdown` until `startedAt`, then `drawing`, then `ended`. */
	status: "'countdown' | 'drawing' | 'ended'",
	/** Epoch ms drawing starts (the Countdown ends). */
	startedAt: "number",
	/** Epoch ms when the round times out (moves forward while paused). */
	endsAt: "number",
	/** Set while Jev outage pauses the timer: ms left at pause time. */
	pausedRemainingMs: "number | null",
	winnerId: "string | null",
	/** Highest probability for the correct Word reached per playerId. */
	peaks: "Record<string, number>",
});
export type Round = typeof RoundSchema.infer;

export const PlacementSchema = type({
	playerId: "string",
	place: "1 | 2 | 3",
	points: "number",
	peakProbability: "number",
});
export type Placement = typeof PlacementSchema.infer;

export const RoundResultSchema = type({
	number: "number",
	wordId: WordIdSchema,
	winnerId: "string | null",
	/** Nobody reached the bar in time. */
	jevWins: "boolean",
	placements: PlacementSchema.array(),
	/** Last festiveness score per playerId (display only). */
	festive: "Record<string, number>",
	naughtyCounts: "Record<string, number>",
});
export type RoundResult = typeof RoundResultSchema.infer;

export const PeakMomentSchema = type({ playerId: "string", wordId: WordIdSchema, probability: "number", at: "number" });
export type PeakMoment = typeof PeakMomentSchema.infer;

/** Judge calls and their spend over some span (one Round). Cost is estimated from tokens unless the provider reports it. */
export const SpendSchema = type({
	calls: "number",
	failures: "number",
	totalTokens: "number",
	estimatedCostUsd: "number",
});
export type Spend = typeof SpendSchema.infer;

/** Judge stats for the current Game; `round` covers calls since the latest Round started. */
export const JevStatsSchema = type({
	calls: "number",
	failures: "number",
	medianLatencyMs: "number | null",
	totalTokens: "number",
	estimatedCostUsd: "number",
	peakMoments: PeakMomentSchema.array(),
	round: SpendSchema,
});
export type JevStats = typeof JevStatsSchema.infer;

export const RoomPhaseSchema = type("'lobby' | 'round' | 'results' | 'final'");
export type RoomPhase = typeof RoomPhaseSchema.infer;

/** Which Judge answers for Santa (server env). Shown to the host only. */
export const JudgeKindSchema = type("'mock' | 'jev-openrouter' | 'gemini' | 'jev-typesafe'");
export type JudgeKind = typeof JudgeKindSchema.infer;

export const RoomSchema = type({
	code: RoomCodeSchema,
	phase: RoomPhaseSchema,
	/** 1-based Game in this Room; bumped by Play again. */
	gameNumber: "number.integer >= 1",
	judge: JudgeKindSchema,
	players: PlayerSchema.array(),
	round: RoundSchema.or("null"),
	/** Rounds finished this Game. */
	roundsPlayed: "number",
	totalRounds: "number",
	lastResult: RoundResultSchema.or("null"),
	/** Jev failing: banner shown, timer paused. */
	outage: "boolean",
	stats: JevStatsSchema,
});
export type Room = typeof RoomSchema.infer;
