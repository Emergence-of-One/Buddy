export type ThemeOption = 'cyber-dark' | 'light' | 'matrix' | 'cyberpunk';
export type UIScaleOption = 'compact' | 'normal' | 'large';

export interface AppSettings {
  theme: ThemeOption;
  uiScale: UIScaleOption;
  masterVolume: number; // 0 to 100
  soundEffects: boolean;
  ambientHum: boolean;
  systemAlerts: boolean;
  taskNotifications: boolean;
  anomalyAlerts: boolean;
  digestFrequency: 'realtime' | 'hourly' | 'daily' | 'muted';
  persistentAuth: boolean;
  rememberCredentials: boolean;
  quickResumeManualOverride: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'cyber-dark',
  uiScale: 'normal',
  masterVolume: 80,
  soundEffects: true,
  ambientHum: false,
  systemAlerts: true,
  taskNotifications: true,
  anomalyAlerts: true,
  digestFrequency: 'realtime',
  persistentAuth: true,
  rememberCredentials: true,
  quickResumeManualOverride: true,
};

export type Tab = 
  | 'landing'
  | 'dashboard'
  | 'chat'
  | 'library'
  | 'guides'
  | 'recommendations'
  | 'clinic'
  | 'invites'
  | 'locker'
  | 'scene'
  | 'crosspost'
  | 'twitch'
  | 'youtube'
  | 'clientbase'
  | 'rig'
  | 'drive'
  | 'registry'
  | 'catalogue'
  | 'anomalies'
  | 'tests';

export type UserSubscriptionTier = 'recruit' | 'pro' | 'syndicate';
export type SubscriptionStatus = 'active' | 'trial' | 'canceled' | 'free';
export type BillingCycle = 'monthly' | 'annual' | 'lifetime';

// --- Chat & SSE ---
export interface ChatMessage {
  id: string;
  sender: 'user' | 'buddy' | 'system';
  content: string;
  timestamp: string;
  category?: 'telemetry' | 'vod' | 'meta' | 'build' | 'general';
  metadata?: {
    game?: string;
    actionItems?: string[];
    confidence?: number;
    recommendedTab?: Tab;
  };
}

// --- Library & Ledgers (Marvel Rivals, Forza, Cyberpunk, KCD) ---
export interface MarvelRivalsHeroStat {
  hero: string;
  role: 'Vanguard' | 'Duelist' | 'Strategist';
  winRate: number; // %
  kda: number;
  pickRate: number;
  season: 'S0' | 'S1';
  notes: string;
}

export interface MarvelRivalsSeasonComparison {
  season0: {
    heroes: MarvelRivalsHeroStat[];
    topHero: string;
    avgWinRate: number;
    kdaAvg: number;
    matchesPlayed: number;
  };
  season1: {
    heroes: MarvelRivalsHeroStat[];
    topHero: string;
    xpAccumulated: number;
    avgAssists: number;
    totalDamageBlocked: number;
    matchesPlayed: number;
  };
  totalHeroesInMeta: number; // 47 heroes
  totalMapsInMeta: number; // 20 maps
}

export interface ForzaRecordItem {
  id: string;
  track: string;
  car: string;
  class: string;
  lapTime: string;
  splitDelta: string; // e.g. "00:08.809 dead-heat"
  topSpeedKmh: number; // 313 km/h
  skillChainPoints: number; // 12,000 chain
  verifiedBy: string;
  date: string;
}

export interface GameLibraryEntry {
  id: string;
  title: string;
  platform: string;
  status: 'Active Mastery' | 'Telemetry Monitored' | 'Benchmark Sandbox' | 'Quarantined';
  hoursLogged: number;
  syncEfficiency: number;
  activeBuild: string;
  specialNotice?: string;
  quickResumeStatus: 'Enabled' | 'Preserved' | 'Disabled (Fix CB2077-001)';
}

// --- Guides & Tips ---
export interface GuideItem {
  id: string;
  title: string;
  game: string;
  category: 'Macro Strategy' | 'Mechanics & Aim' | 'Economic Exploit' | 'Team-Up Synergy';
  author: string;
  verified: boolean;
  upvotes: number;
  content: string;
  keySteps: string[];
  tags: string[];
  recommendedTier: UserSubscriptionTier;
}

export interface CoachTipItem {
  id: string;
  game: string;
  tip: string;
  context: string;
  impactScore: number;
}

// --- Recommendations & Rec-Explain ---
export interface NeuralRecommendation {
  id: string;
  type: 'Hero Swap' | 'Input Calibration' | 'Positioning Adjust' | 'Hardware Remediation';
  game: string;
  title: string;
  summary: string;
  confidence: number;
  telemetryTrigger: string;
  explanation: {
    why: string;
    dataPoint: string;
    expectedGain: string;
    riskIfNotApplied: string;
  };
  applied: boolean;
}

// --- Clinic & CB2077-001 Mirror Crash ---
export interface CB2077TelemetryReport {
  incidentId: 'CB2077-001';
  targetTimestamp: '00:35';
  incidentTitle: 'Mirror Crash & Brain Wash Kabayan PISCES';
  occurrenceTime: '6:09 AM UTC';
  rootCause: 'Quick Resume memory heap fragmentation during Kabayan PISCES scene mirror reflection render';
  solutionProtocol: 'Manual Cache Purge + Disable Quick Resume profile for Cyberpunk (preserve for KCD)';
  telemetryData: {
    frameDrop: string;
    vramSpikeMb: number;
    xboxOneOsBuild: string; // 10.0.26100.7815
    networkThroughput: string; // 400Mbps
    latency: string; // 4ms
  };
  status: 'Resolved (Quarantined)';
}

export interface FrameCVAnalysis {
  frameId: string;
  imageUrl: string;
  timestamp: string;
  detectedObjects: Array<{ label: string; box: [number, number, number, number]; confidence: number }>;
  aimVectorDeviationDeg: number;
  anomaliesDetected: string[];
}

export interface ClinicAnnotation {
  id: string;
  timestamp: string;
  author: string;
  type: 'Precision Weave' | 'Gap Jump' | 'Crash Anomaly' | 'Cooldown Waste' | 'Audio Latency';
  confidence: number;
  description: string;
  fixStatus: 'Pending' | 'Applied' | 'Verified';
}

// --- Pilot Dossiers & Skill Issue Invites ---
export interface PilotDossier {
  id: string;
  callsign: string;
  realHandle: string;
  rank: string;
  primaryDiscipline: string;
  syncLatencyMs: number;
  neuralAccuracy: number;
  squadRole: 'Apex Frag' | 'Initiator' | 'Support Anchor' | 'Tactical Lead';
  clearanceLevel: 'Recruit' | 'Pro Athlete' | 'Syndicate Pilot';
  claimedAt: string;
  status: 'Active Mission' | 'Standby' | 'Reviewing VOD';
}

export interface SkillIssueInvite {
  id: string;
  inviteCode: string;
  issuedBy: string;
  intendedRecipient?: string;
  assignedSeat: string;
  skillTierGranted: UserSubscriptionTier;
  claimed: boolean;
  claimedByCallsign?: string;
  claimedAt?: string;
  expiresInDays: number;
  claimUrl: string;
}

// --- Goal & Task Bidirectional State (Locker Room) ---
export interface TrainingGoal {
  id: string;
  title: string;
  description: string;
  targetDate: string;
  linkedTaskIds: string[]; // Goal -> Task
  category: 'Mechanics' | 'Game Sense' | 'Hardware/Rig' | 'Teamwork';
  progress: number;
}

export interface TaskSubTask {
  id: string;
  title: string;
  completed: boolean;
}

export interface TrainingTaskWithGoal {
  id: string;
  title: string;
  priority: 'High' | 'Medium' | 'Low';
  game: string;
  progress: number;
  timeSpent?: number;
  goalId?: string; // Task -> Goal bidirectional link
  subTasks?: TaskSubTask[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskGoalLinkState {
  tasks: TrainingTaskWithGoal[];
  goals: TrainingGoal[];
  selectedTaskIds: string[];
}

export type TaskGoalAction = 
  | { type: 'BULK_LINK_TASKS'; goalId: string; taskIds: string[] }
  | { type: 'UNLINK_TASK'; taskId: string }
  | { type: 'TOGGLE_TASK_SELECTION'; taskId: string }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'UPDATE_TASK_PROGRESS'; taskId: string; progress: number }
  | { type: 'UPDATE_TASK_SUBTASKS'; taskId: string; subTasks: TaskSubTask[]; progress?: number }
  | { type: 'ADD_TASK'; task: TrainingTaskWithGoal }
  | { type: 'ADD_GOAL'; goal: TrainingGoal };

// --- Cross-Post Studio ---
export interface CrossPostJob {
  id: string;
  sourceStream: 'Twitch xcentricg';
  clipTitle: string;
  rawTimestamp: string;
  durationSeconds: number;
  eklipseAspectRatio: '9:16 Vertical';
  targets: {
    instagramReels: 'Queued' | 'Published' | 'Failed';
    facebookReels: 'Queued' | 'Published' | 'Failed';
    threads: 'Queued' | 'Published' | 'Failed';
    youtubeShorts: 'Queued' | 'Published' | 'Failed';
    xPlatform: 'Queued' | 'Published' | 'Failed';
    psnNetwork: 'Synced XCentricGG' | 'Pending';
  };
  hashtags: string[];
  createdAt: string;
  thumbnailUrl?: string;
}

// --- 33 Verification Tests ---
export interface VerificationTestItem {
  id: string;
  category: 'Logic (21)' | 'UI (12)';
  name: string;
  description: string;
  status: 'passed' | 'running' | 'failed';
  durationMs: number;
}

export interface ClientAssignedTask {
  id: string;
  title: string;
  priority: 'High' | 'Medium' | 'Low';
  status: 'Pending' | 'In Progress' | 'Completed';
  dueDate?: string;
  assignedAt: string;
}

export interface ClientActivityEntry {
  id: string;
  type: 'session' | 'vod_review' | 'task_completion' | 'note' | 'hardware_tune';
  description: string;
  timestamp: string;
  impactScore?: number;
}

// --- Retained Existing Types ---
export interface ClientAssessmentRecord {
  id: string;
  name: string;
  gamerTag: string;
  avatarUrl?: string;
  email: string;
  game: string;
  tier: UserSubscriptionTier;
  status: 'optimal' | 'on_track' | 'bottlenecked' | 'at_risk';
  syncEfficiency: number;
  neuralCreditsUsed: number;
  lastActive: string;
  churnRisk: 'low' | 'moderate' | 'high';
  hardwareStatus: {
    rigScore: number;
    bottleneck: string;
    fpsTargetMet: boolean;
  };
  metrics: {
    aimDiscipline: number;
    positioning: number;
    cooldownDiscipline: number;
    reactionLatencyMs: number;
    vodReviewsCompleted: number;
  };
  coachAssessment: string;
  recommendedAction: string;
  trainingTasksAssigned: number;
  trainingTasksCompleted: number;
  joinedDate: string;
  progressionHistory?: Array<{ week: string; efficiency: number; reactionMs: number }>;
  assignedTasks?: ClientAssignedTask[];
  recentActivity?: ClientActivityEntry[];
}

export interface ClientBaseSummary {
  totalClients: number;
  activeCoached: number;
  syndicateTeams: number;
  avgSyncEfficiency: number;
  mrrContribution: number;
  totalNeuralCreditsConsumed: number;
  churnRiskCount: number;
  tierBreakdown: {
    recruit: number;
    pro: number;
    syndicate: number;
  };
}

export interface HardwareVendorItem {
  id: string;
  name: string;
  type: string;
  vendor: string;
  price: number;
  status: string;
  specs: Record<string, string>;
  affiliateUrl?: string;
  estimatedFpsGain?: string;
}

export interface PricingTier {
  id: UserSubscriptionTier;
  name: string;
  priceMonthly: number;
  priceYearly: number;
  badge: string;
  popular?: boolean;
  features: string[];
}

export interface Entity {
  id: string;
  title: string;
  type: string;
  description: string;
  status: 'Synced' | 'Pending' | 'Processing';
  meta?: string;
}

export interface ClinicMarker {
  id: string;
  type: string;
  timestamp: string;
  confidence: number;
  description: string;
  author?: string;
  category?: 'cooldown' | 'crosshair' | 'positioning' | 'comms' | 'audio_sync';
  isSharedTeamMarker?: boolean;
}

export interface SyndicateTeam {
  id: string;
  name: string;
  ownerId: string;
  inviteCode: string;
  members: Array<{
    uid: string;
    email: string;
    role: 'coach' | 'captain' | 'player';
    joinedAt: string;
  }>;
  createdAt: string;
}

export type TaskSortField = 'default' | 'priority' | 'progress' | 'timeSpent';
export type SortDirection = 'asc' | 'desc';
export type TaskFilterMode = 'all' | 'high_priority' | 'in_progress' | 'completed' | 'optimal';

export interface TrainingTask {
  id: string;
  title: string;
  priority: 'High' | 'Medium' | 'Low';
  game: string;
  progress: number;
  timeSpent?: number;
  goalId?: string;
  subTasks?: TaskSubTask[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnomalyItem {
  id: string;
  title: string;
  severity: 'Critical' | 'Warning' | 'Info';
  subsystem: string;
  timestamp: string;
  resolved: boolean;
  logTrace: string;
  remediationStep: string;
}

export interface AppUser {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
  isAnonymous?: boolean;
  providerData?: Array<{ providerId: string }>;
  tier?: UserSubscriptionTier;
  neuralCredits?: number;
  subscriptionStatus?: SubscriptionStatus;
  billingCycle?: BillingCycle;
}

export type ExportFrequency = '15m' | '1h' | '6h' | '12h' | '24h' | 'weekly';
export type ExportDatasetScope = 'tasks' | 'tasks_and_clinic' | 'full_telemetry';

export interface DriveExportPreset {
  id: string;
  name: string;
  description: string;
  badge?: string;
  isBuiltIn?: boolean;
  frequency: ExportFrequency;
  includeCompleted: boolean;
  includeSyncEfficiency: boolean;
  autoUploadToDrive: boolean;
  destinationFolder: string;
  fileNamePrefix: string;
  datasetScope: ExportDatasetScope;
  createdAt?: string;
}

export interface AutomatedDriveExportConfig {
  enabled: boolean;
  activePresetId?: string;
  frequency: ExportFrequency;
  includeCompleted: boolean;
  includeSyncEfficiency: boolean;
  autoUploadToDrive: boolean;
  destinationFolder: string;
  fileNamePrefix?: string;
  datasetScope?: ExportDatasetScope;
  lastExportAt: string | null;
  lastExportStatus: 'success' | 'failed' | 'idle' | 'auth_required';
  lastExportFileName?: string;
  lastExportFileId?: string;
  lastExportWebViewLink?: string;
  totalExportRuns: number;
}

export interface DriveExportLogItem {
  id: string;
  timestamp: string;
  fileName: string;
  taskCount: number;
  status: 'synced_to_drive' | 'staged_offline' | 'auth_required';
  fileId?: string;
  webViewLink?: string;
  fileSize?: string;
  error?: string;
  trigger: 'automated_schedule' | 'manual_test' | 'quick_preset' | 'json_backup';
  presetName?: string;
  destinationFolder?: string;
}

export const DEFAULT_AUTOMATED_EXPORT_CONFIG: AutomatedDriveExportConfig = {
  enabled: false,
  activePresetId: 'preset_hourly_standard',
  frequency: '1h',
  includeCompleted: true,
  includeSyncEfficiency: true,
  autoUploadToDrive: true,
  destinationFolder: 'Buddy_Sensei_Backups/Hourly_Sync',
  fileNamePrefix: 'Sensei_Training_Progress',
  datasetScope: 'tasks',
  lastExportAt: null,
  lastExportStatus: 'idle',
  totalExportRuns: 0
};

// --- The Scene: Orgs, Teams, Players (Chunk 3) ---
export interface EsportsOrg {
  id: string;
  name: string;
  tag: string;
  region: string;
  winRate: number;
  rank: number;
  founded: string;
  disciplines: string[];
  bio: string;
  color: string;
  verified: boolean;
}

export interface EsportsTeamRosterMember {
  callsign: string;
  role: string;
  mainHero: string;
  accuracy: string;
}

export interface EsportsTeam {
  id: string;
  orgId: string;
  name: string;
  game: string;
  division: string;
  scrimRecord: string;
  winRate: number;
  captain: string;
  roster: EsportsTeamRosterMember[];
}

export interface EsportsPlayer {
  id: string;
  callsign: string;
  org: string;
  role: string;
  rank: string;
  winRate: number;
  kda: number;
  main: string;
  clearance: string;
}

export interface SceneData {
  orgs: EsportsOrg[];
  teams: EsportsTeam[];
  players: EsportsPlayer[];
}
