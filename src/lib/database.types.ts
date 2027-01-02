/**
 * Hand-maintained TypeScript schema definition matching the BridgeLab
 * PostgreSQL migrations in `migrations/`.
 *
 * Designed for `@aws-amplifygen3/postgrest-js` `PostgrestClient<BridgeLabDatabase>`.
 * Once a local or deployed Amplify Gen 3 backend has applied these migrations,
 * you can compare/regenerate types with:
 *   `aws amplifygen3 local gen-types --output-file src/lib/database.generated.ts`
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type SessionStatus = 'active' | 'ended' | 'archived'
export type AccountRole = 'instructor' | 'participant'
export type SessionMemberRole = 'instructor' | 'participant'
export type TaskProgressStatus = 'not_started' | 'in_progress' | 'done' | 'stuck'
export type HelpRequestStatus = 'open' | 'claimed' | 'resolved'
export type PermissionScope = 'read_only'
export type PermissionGrantStatus =
  | 'requested'
  | 'approved'
  | 'revoked'
  | 'expired'
  | 'denied'
export type PermissionDecision = 'approve' | 'deny'

export type AuditAction =
  | 'session.created'
  | 'session.joined'
  | 'session.meet_link_updated'
  | 'progress.updated'
  | 'help.requested'
  | 'help.resolved'
  | 'assistance.note_sent'
  | 'permission.requested'
  | 'permission.approved'
  | 'permission.denied'
  | 'permission.revoked'
  | 'permission.expired'
  | (string & {})

export interface ProfileRow {
  id: string
  display_name: string
  role: AccountRole | null
  created_at: string
  updated_at: string
}

export interface ProfileInsert {
  id?: string
  display_name: string
  created_at?: string
  updated_at?: string
}

export interface ProfileUpdate {
  id?: string
  display_name?: string
}

export interface SessionRow {
  id: string
  instructor_id: string
  title: string
  description: string
  join_code_hash: string
  meet_url: string | null
  status: SessionStatus
  created_at: string
  expires_at: string
}

/** Public session fields safe to project in client queries (omits join_code_hash). */
export type PublicSession = Omit<SessionRow, 'join_code_hash'>

export interface SessionInsert {
  id?: string
  instructor_id?: string
  title: string
  description?: string
  join_code_hash: string
  meet_url?: string | null
  status?: SessionStatus
  created_at?: string
  expires_at: string
}

export interface SessionUpdate {
  title?: string
  description?: string
  meet_url?: string | null
  status?: SessionStatus
  expires_at?: string
}

export interface SessionMemberRow {
  session_id: string
  user_id: string
  role: SessionMemberRole
  joined_at: string
  last_seen_at: string
}

export interface TaskRow {
  id: string
  session_id: string
  title: string
  instructions: string
  check_command: string
  sort_order: number
  created_at: string
}

export interface TaskInsert {
  id?: string
  session_id: string
  title: string
  instructions?: string
  check_command?: string
  sort_order?: number
  created_at?: string
}

export interface TaskUpdate {
  title?: string
  instructions?: string
  check_command?: string
  sort_order?: number
}

export interface TaskProgressRow {
  task_id: string
  user_id: string
  status: TaskProgressStatus
  note: string
  updated_at: string
}

export interface TaskProgressInsert {
  task_id: string
  user_id?: string
  status?: TaskProgressStatus
  note?: string
  updated_at?: string
}

export interface TaskProgressUpdate {
  task_id?: string
  user_id?: string
  status?: TaskProgressStatus
  note?: string
}

export interface HelpRequestRow {
  id: string
  session_id: string
  participant_id: string
  task_id: string | null
  message: string
  status: HelpRequestStatus
  created_at: string
  resolved_at: string | null
}

export interface HelpRequestInsert {
  id?: string
  session_id: string
  participant_id?: string
  task_id?: string | null
  message: string
  status?: HelpRequestStatus
  created_at?: string
  resolved_at?: string | null
}

export interface HelpRequestUpdate {
  status?: HelpRequestStatus
  resolved_at?: string | null
}

export interface PermissionGrantRow {
  id: string
  session_id: string
  participant_id: string
  instructor_id: string
  scope: PermissionScope
  status: PermissionGrantStatus
  requested_at: string
  decided_at: string | null
  expires_at: string | null
}

export interface PermissionGrantInsert {
  id?: string
  session_id: string
  participant_id: string
  instructor_id?: string
  scope?: PermissionScope
  status?: PermissionGrantStatus
  requested_at?: string
  decided_at?: string | null
  expires_at?: string | null
}

export interface PermissionGrantUpdate {
  status?: PermissionGrantStatus
  decided_at?: string | null
  expires_at?: string | null
}

export interface AuditLogRow {
  id: string
  session_id: string
  actor_id: string
  action: AuditAction
  target_id: string | null
  metadata: Json
  created_at: string
}

export interface PracticeTerminalLogRow {
  id: string
  session_id: string
  participant_id: string
  task_id: string | null
  cwd: string
  command: string
  output: string
  exit_code: number
  auto_checked_task_id: string | null
  created_at: string
}

export interface PracticeTerminalLogInsert {
  id?: string
  session_id: string
  participant_id?: string
  task_id?: string | null
  cwd?: string
  command: string
  output?: string
  exit_code?: number
  auto_checked_task_id?: string | null
  created_at?: string
}

export interface AssistanceNoteRow {
  id: string
  session_id: string
  participant_id: string
  instructor_id: string
  task_id: string | null
  help_request_id: string | null
  body: string
  created_at: string
}

export interface HelpQueuePositionRow {
  help_request_id: string | null
  queue_position: number
  total_waiting: number
  status: HelpRequestStatus
  is_mine: boolean
}

export interface CreateSessionRpcRow {
  id: string
  instructor_id: string
  title: string
  description: string
  status: SessionStatus
  join_code: string
  created_at: string
  expires_at: string
}

export interface JoinSessionRpcRow {
  session_id: string
  title: string
  description: string
  status: SessionStatus
  role: SessionMemberRole
  joined_at: string
  expires_at: string
}

/**
 * PostgREST database schema matching `@aws-amplifygen3/postgrest-js` GenericSchema.
 * Note: uses `type` aliases (not `interface`) for table/function records so TypeScript
 * satisfies `Record<string, unknown>` index-signature constraints in PostgrestClient.
 */
export type BridgeLabDatabase = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          display_name: string
          role: AccountRole | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          display_name: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          display_name?: string
        }
        Relationships: []
      }
      sessions: {
        Row: {
          id: string
          instructor_id: string
          title: string
          description: string
          join_code_hash: string
          meet_url: string | null
          status: SessionStatus
          created_at: string
          expires_at: string
        }
        Insert: {
          id?: string
          instructor_id?: string
          title: string
          description?: string
          join_code_hash: string
          meet_url?: string | null
          status?: SessionStatus
          created_at?: string
          expires_at: string
        }
        Update: {
          title?: string
          description?: string
          meet_url?: string | null
          status?: SessionStatus
          expires_at?: string
        }
        Relationships: []
      }
      session_members: {
        Row: {
          session_id: string
          user_id: string
          role: SessionMemberRole
          joined_at: string
          last_seen_at: string
        }
        Insert: {
          session_id: string
          user_id: string
          role: SessionMemberRole
          joined_at?: string
          last_seen_at?: string
        }
        Update: {
          last_seen_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'session_members_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'sessions'
            referencedColumns: ['id']
          },
        ]
      }
      tasks: {
        Row: {
          id: string
          session_id: string
          title: string
          instructions: string
          check_command: string
          sort_order: number
          created_at: string
        }
        Insert: {
          id?: string
          session_id: string
          title: string
          instructions?: string
          check_command?: string
          sort_order?: number
          created_at?: string
        }
        Update: {
          title?: string
          instructions?: string
          check_command?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: 'tasks_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'sessions'
            referencedColumns: ['id']
          },
        ]
      }
      task_progress: {
        Row: {
          task_id: string
          user_id: string
          status: TaskProgressStatus
          note: string
          updated_at: string
        }
        Insert: {
          task_id: string
          user_id?: string
          status?: TaskProgressStatus
          note?: string
          updated_at?: string
        }
        Update: {
          task_id?: string
          user_id?: string
          status?: TaskProgressStatus
          note?: string
        }
        Relationships: [
          {
            foreignKeyName: 'task_progress_task_id_fkey'
            columns: ['task_id']
            isOneToOne: false
            referencedRelation: 'tasks'
            referencedColumns: ['id']
          },
        ]
      }
      help_requests: {
        Row: {
          id: string
          session_id: string
          participant_id: string
          task_id: string | null
          message: string
          status: HelpRequestStatus
          created_at: string
          resolved_at: string | null
        }
        Insert: {
          id?: string
          session_id: string
          participant_id?: string
          task_id?: string | null
          message: string
          status?: HelpRequestStatus
          created_at?: string
          resolved_at?: string | null
        }
        Update: {
          status?: HelpRequestStatus
          resolved_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'help_requests_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'sessions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'help_requests_task_id_fkey'
            columns: ['task_id']
            isOneToOne: false
            referencedRelation: 'tasks'
            referencedColumns: ['id']
          },
        ]
      }
      permission_grants: {
        Row: {
          id: string
          session_id: string
          participant_id: string
          instructor_id: string
          scope: PermissionScope
          status: PermissionGrantStatus
          requested_at: string
          decided_at: string | null
          expires_at: string | null
        }
        Insert: {
          id?: string
          session_id: string
          participant_id: string
          instructor_id?: string
          scope?: PermissionScope
          status?: PermissionGrantStatus
          requested_at?: string
          decided_at?: string | null
          expires_at?: string | null
        }
        Update: {
          status?: PermissionGrantStatus
          decided_at?: string | null
          expires_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'permission_grants_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'sessions'
            referencedColumns: ['id']
          },
        ]
      }
      audit_log: {
        Row: {
          id: string
          session_id: string
          actor_id: string
          action: AuditAction
          target_id: string | null
          metadata: Json
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: 'audit_log_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'sessions'
            referencedColumns: ['id']
          },
        ]
      }
      practice_terminal_logs: {
        Row: {
          id: string
          session_id: string
          participant_id: string
          task_id: string | null
          cwd: string
          command: string
          output: string
          exit_code: number
          auto_checked_task_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          session_id: string
          participant_id?: string
          task_id?: string | null
          cwd?: string
          command: string
          output?: string
          exit_code?: number
          auto_checked_task_id?: string | null
          created_at?: string
        }
        Update: never
        Relationships: [
          {
            foreignKeyName: 'practice_terminal_logs_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'sessions'
            referencedColumns: ['id']
          },
        ]
      }
      assistance_notes: {
        Row: {
          id: string
          session_id: string
          participant_id: string
          instructor_id: string
          task_id: string | null
          help_request_id: string | null
          body: string
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: 'assistance_notes_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'sessions'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: Record<string, never>
    Functions: {
      set_account_role: {
        Args: {
          p_role: AccountRole
          p_display_name?: string | null
        }
        Returns: {
          id: string
          display_name: string
          role: AccountRole | null
          created_at: string
          updated_at: string
        }
      }
      create_session: {
        Args: {
          p_title: string
          p_description?: string
        }
        Returns: {
          id: string
          instructor_id: string
          title: string
          description: string
          status: SessionStatus
          join_code: string
          created_at: string
          expires_at: string
        }[]
      }
      join_session: {
        Args: {
          p_code: string
        }
        Returns: {
          session_id: string
          title: string
          description: string
          status: SessionStatus
          role: SessionMemberRole
          joined_at: string
          expires_at: string
        }[]
      }
      request_help: {
        Args: {
          p_session_id: string
          p_message: string
          p_task_id?: string | null
        }
        Returns: {
          id: string
          session_id: string
          participant_id: string
          task_id: string | null
          message: string
          status: HelpRequestStatus
          created_at: string
          resolved_at: string | null
        }
      }
      resolve_help: {
        Args: {
          p_help_request_id: string
        }
        Returns: {
          id: string
          session_id: string
          participant_id: string
          task_id: string | null
          message: string
          status: HelpRequestStatus
          created_at: string
          resolved_at: string | null
        }
      }
      get_session_help_queue_positions: {
        Args: {
          p_session_id: string
        }
        Returns: {
          help_request_id: string | null
          queue_position: number
          total_waiting: number
          status: HelpRequestStatus
          is_mine: boolean
        }[]
      }
      send_assistance_note: {
        Args: {
          p_session_id: string
          p_participant_id: string
          p_body: string
          p_task_id?: string | null
          p_help_request_id?: string | null
        }
        Returns: {
          id: string
          session_id: string
          participant_id: string
          instructor_id: string
          task_id: string | null
          help_request_id: string | null
          body: string
          created_at: string
        }
      }
      request_permission: {
        Args: {
          p_session_id: string
          p_participant_id: string
          p_scope?: PermissionScope
        }
        Returns: {
          id: string
          session_id: string
          participant_id: string
          instructor_id: string
          scope: PermissionScope
          status: PermissionGrantStatus
          requested_at: string
          decided_at: string | null
          expires_at: string | null
        }
      }
      decide_permission: {
        Args: {
          p_grant_id: string
          p_decision: PermissionDecision
        }
        Returns: {
          id: string
          session_id: string
          participant_id: string
          instructor_id: string
          scope: PermissionScope
          status: PermissionGrantStatus
          requested_at: string
          decided_at: string | null
          expires_at: string | null
        }
      }
      revoke_permission: {
        Args: {
          p_grant_id: string
        }
        Returns: {
          id: string
          session_id: string
          participant_id: string
          instructor_id: string
          scope: PermissionScope
          status: PermissionGrantStatus
          requested_at: string
          decided_at: string | null
          expires_at: string | null
        }
      }
      heartbeat: {
        Args: {
          p_session_id: string
        }
        Returns: string
      }
    }
  }
}
