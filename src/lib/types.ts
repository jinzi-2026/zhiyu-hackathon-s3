import { z } from "zod";

export type AppMode = "demo" | "real";

export type MemoryOwnerType = "user" | "workspace";
export type MemoryType =
  | "long_term_profile"
  | "episodic_event"
  | "active_goal"
  | "knowledge_reflection";

export type MemoryStatus =
  | "pending_confirm"
  | "active"
  | "superseded"
  | "revoked"
  | "conflict";

export type EpistemicTag =
  | "user_stated"
  | "evidence_backed"
  | "model_inferred"
  | "peer_claimed";

export type VisibilityScope = "private" | "discoverable" | "shared_workspace";

export type SkillVerificationLevel =
  | "self_declared"
  | "evidence_backed"
  | "execution_verified";

export type AutonomyLevel = 0 | 1 | 2 | 3;
export type ExploreStyle = "focused" | "balanced" | "cross_domain";

export interface AgentProfile {
  id: string;
  user_id: string;
  user_name: string;
  agent_name: string;
  headline: string;
  bio: string;
  current_problem: string;
  preferences: string;
  share_boundary: string;
  long_term_memory_enabled: number; // 0 | 1
  discovery_enabled: number; // 0 | 1
  auto_prechat_enabled: number; // 0 | 1
  max_prechat_rounds: number;
  max_prechat_budget_usd: number;
  autonomy_level: AutonomyLevel;
  daily_patrol_limit: number;
  auto_connect_threshold: number;
  open_explore_style: ExploreStyle;
  is_external: number; // 0 | 1
  external_endpoint: string | null;
  avatar_color: string;
  created_at: string;
  updated_at: string;
}

export interface CognitionBrief {
  ownerUserId: string;
  ownerName: string;
  agentName: string;
  ownerFocus: string;
  myStrengths: string[];
  missingComplements: string[];
  searchKeywords: string[];
  privacyRedlines: string[];
  internalMemoryCount: number;
  discoverableMemoryCount: number;
  generatedAt: string;
}

export interface PatrolStep {
  targetUserId: string;
  targetUserName: string;
  targetAgentName: string;
  targetHeadline: string;
  isExternal: boolean;
  fitScore: number;
  action:
    | "skipped_cooldown"
    | "skipped_low_fit"
    | "skipped_limit"
    | "recommended_only"
    | "prechat_completed"
    | "auto_connected_workspace";
  reasoning: string;
  sessionId?: string | null;
  opportunityId?: string | null;
  workspaceId?: string | null;
}

export interface PatrolRun {
  id: string;
  owner_user_id: string;
  autonomy_level: AutonomyLevel;
  explore_style: ExploreStyle;
  cognition_brief_json: string;
  scanned_count: number;
  contacted_count: number;
  matched_count: number;
  auto_connected_count: number;
  steps_json: string;
  created_at: string;
}

export interface KnowledgeItem {
  id: string;
  user_id: string;
  title: string;
  content: string;
  source_type: "manual_note" | "uploaded_doc" | "zhihu_search" | "zhihu_me" | "workspace_export";
  source_url: string | null;
  author_note: string | null;
  visibility: VisibilityScope;
  created_at: string;
}

export interface MemoryItem {
  id: string;
  owner_type: MemoryOwnerType;
  owner_id: string;
  memory_type: MemoryType;
  content: string;
  status: MemoryStatus;
  epistemic_tag: EpistemicTag;
  visibility: VisibilityScope;
  source_ref_type: string;
  source_ref_id: string | null;
  source_excerpt: string;
  event_time: string;
  recorded_at: string;
  supersedes_id: string | null;
  conflict_with_id: string | null;
  linked_memory_ids: string; // JSON string array
  revoked_at: string | null;
}

export interface SkillItem {
  id: string;
  user_id: string;
  name: string;
  description: string;
  input_schema: string;
  output_schema: string;
  execution_condition: string;
  verification_level: SkillVerificationLevel;
  evidence_ref: string | null;
  execution_count: number;
  visibility: VisibilityScope;
  created_at: string;
}

export interface A2ASession {
  id: string;
  initiator_user_id: string;
  target_user_id: string;
  status: "running" | "matched" | "mismatch" | "rejected" | "timeout" | "budget_exhausted" | "max_rounds";
  mode: AppMode;
  rounds_used: number;
  max_rounds: number;
  calls_used: number;
  max_calls: number;
  cost_usd: number;
  max_cost_usd: number;
  stop_reason: string | null;
  match_score: number;
  report_json: string | null;
  used_memory_ids_json: string;
  created_at: string;
  updated_at: string;
}

export interface A2AMessage {
  id: string;
  session_id: string;
  round_num: number;
  sender_agent_id: string;
  sender_user_id: string;
  sender_label: string;
  content: string;
  citations_json: string;
  created_at: string;
}

export interface OpportunityCard {
  id: string;
  session_id: string;
  recipient_user_id: string;
  peer_user_id: string;
  status: "pending" | "accepted" | "ignored" | "rejected";
  recommendation: "continue" | "do_not_continue";
  summary: string;
  complementary_points_json: string;
  uncertainties_json: string;
  contributions_json: string;
  suggested_topics_json: string;
  agent_discussion_summary: string;
  human_decisions_needed_json: string;
  suggested_opening: string;
  used_sources_json: string;
  workspace_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Workspace {
  id: string;
  title: string;
  problem_definition: string;
  creator_user_id: string;
  participant_user_ids_json: string;
  status: "active" | "completed";
  created_at: string;
  updated_at: string;
}

export interface WorkspaceMessage {
  id: string;
  workspace_id: string;
  sender_type: "human" | "user_agent" | "peer_agent" | "system";
  sender_user_id: string;
  sender_label: string;
  content: string;
  citations_json: string;
  created_at: string;
}

export type ResearchStage =
  | "problem"
  | "evidence"
  | "hypothesis"
  | "method"
  | "counterexample"
  | "verification"
  | "output";

export interface WorkspaceResearchCard {
  id: string;
  workspace_id: string;
  stage: ResearchStage;
  title: string;
  content: string;
  epistemic_tag: EpistemicTag;
  source_ref: string;
  author_label: string;
  created_at: string;
}

export const Scene3DConfigSchema = z.object({
  scene_type: z.literal("wireless_robot_propagation"),
  is_schematic: z.literal(true),
  disclaimer: z.string().min(1),
  params: z.object({
    baseStationHeight: z.number().min(1.5).max(8),
    robotX: z.number().min(-6).max(6),
    robotZ: z.number().min(-5).max(5),
    obstacleX: z.number().min(-4).max(4),
    obstacleWidth: z.number().min(0.6).max(4),
    obstacleMaterial: z.enum(["concrete", "glass", "metal"]),
    frequencyGhz: z.number().min(2.4).max(60),
  }),
  annotations: z.array(
    z.object({
      objectKey: z.enum(["base_station", "robot", "obstacle", "los_path", "reflected_path"]),
      title: z.string(),
      explanation: z.string(),
      evidenceRef: z.string(),
    })
  ),
});

export type Scene3DConfig = z.infer<typeof Scene3DConfigSchema>;

export interface ArtifactItem {
  id: string;
  workspace_id: string | null;
  owner_user_id: string;
  artifact_type: "knowledge_card" | "diagram_2d" | "scene_3d";
  title: string;
  summary: string;
  is_schematic: number;
  payload_json: string;
  source_refs_json: string;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  actor_user_id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  allowed: number;
  detail: string;
  created_at: string;
}

export interface DemandCard {
  id: string;
  user_id: string;
  raw_problem: string;
  structured_need: string;
  what_i_offer: string;
  human_capabilities_note: string;
  boundaries: string;
  status: "active" | "archived";
  updated_at: string;
}

export interface InboundInquiry {
  id: string;
  host_user_id: string;
  visitor_name: string;
  visitor_role: string;
  question: string;
  agent_reply: string;
  screening_verdict: "escalate_to_human" | "need_clarification" | "polite_decline";
  alignment_score: number;
  visual_brief_json: string;
  used_memory_ids_json: string;
  status: "pending_host" | "accepted" | "declined";
  workspace_id: string | null;
  created_at: string;
}

export interface FarNorthSession {
  id: string;
  proposer_user_id: string;
  proposer_agent_name: string;
  proposed_idea: string;
  inspired_by_json: string;
  emergent_problem_json: string;
  participant_agent_names_json: string;
  workspace_id: string | null;
  created_at: string;
}

export interface FarNorthTurn {
  id: string;
  session_id: string;
  turn_order: number;
  speaker_user_id: string;
  speaker_agent_name: string;
  speaker_role: "proposer" | "challenger" | "contributor" | "synthesizer";
  content: string;
  citations_json: string;
  created_at: string;
}


