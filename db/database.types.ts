export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      attendances: {
        Row: {
          discipline_id: string
          entry_id: string
          entry_kind: string
          id: string
          matchday_id: string
          season_id: string
          status: string
        }
        Insert: {
          discipline_id: string
          entry_id: string
          entry_kind?: string
          id?: string
          matchday_id: string
          season_id: string
          status: string
        }
        Update: {
          discipline_id?: string
          entry_id?: string
          entry_kind?: string
          id?: string
          matchday_id?: string
          season_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendances_entry_discipline"
            columns: ["discipline_id", "entry_id"]
            isOneToOne: false
            referencedRelation: "discipline_entries"
            referencedColumns: ["discipline_id", "entry_id"]
          },
          {
            foreignKeyName: "attendances_entry_id_entry_kind_fkey"
            columns: ["entry_id", "entry_kind"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "kind"]
          },
          {
            foreignKeyName: "attendances_entry_id_season_id_fkey"
            columns: ["entry_id", "season_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "attendances_matchday_discipline"
            columns: ["matchday_id", "discipline_id"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id", "discipline_id"]
          },
          {
            foreignKeyName: "attendances_matchday_id_season_id_fkey"
            columns: ["matchday_id", "season_id"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id", "season_id"]
          },
        ]
      }
      award_lines: {
        Row: {
          entry_id: string
          id: string
          matchday_id: string
          ordinal: number
          points: number
          reason: string
        }
        Insert: {
          entry_id: string
          id?: string
          matchday_id: string
          ordinal: number
          points: number
          reason: string
        }
        Update: {
          entry_id?: string
          id?: string
          matchday_id?: string
          ordinal?: number
          points?: number
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "award_lines_matchday_id_entry_id_fkey"
            columns: ["matchday_id", "entry_id"]
            isOneToOne: false
            referencedRelation: "awards"
            referencedColumns: ["matchday_id", "entry_id"]
          },
        ]
      }
      awards: {
        Row: {
          entry_id: string
          id: string
          matchday_id: string
          points: number
          position: number
          season_id: string
        }
        Insert: {
          entry_id: string
          id?: string
          matchday_id: string
          points: number
          position: number
          season_id: string
        }
        Update: {
          entry_id?: string
          id?: string
          matchday_id?: string
          points?: number
          position?: number
          season_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "awards_entry_id_season_id_fkey"
            columns: ["entry_id", "season_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "awards_matchday_id_season_id_fkey"
            columns: ["matchday_id", "season_id"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id", "season_id"]
          },
        ]
      }
      casual_match_players: {
        Row: {
          guest_name: string | null
          match_id: string
          player_id: string | null
          side: string
        }
        Insert: {
          guest_name?: string | null
          match_id: string
          player_id?: string | null
          side: string
        }
        Update: {
          guest_name?: string | null
          match_id?: string
          player_id?: string | null
          side?: string
        }
        Relationships: [
          {
            foreignKeyName: "casual_match_players_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "casual_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casual_match_players_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      casual_match_sets: {
        Row: {
          games_a: number
          games_b: number
          match_id: string
          set_number: number
        }
        Insert: {
          games_a: number
          games_b: number
          match_id: string
          set_number: number
        }
        Update: {
          games_a?: number
          games_b?: number
          match_id?: string
          set_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "casual_match_sets_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "casual_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      casual_matches: {
        Row: {
          created_at: string
          created_by: string
          id: string
          played_on: string
          score_a: number | null
          score_b: number | null
          sport: string
          team_a: string | null
          team_b: string | null
          updated_at: string
          updated_by: string
          winner_side: string | null
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          played_on: string
          score_a?: number | null
          score_b?: number | null
          sport: string
          team_a?: string | null
          team_b?: string | null
          updated_at?: string
          updated_by: string
          winner_side?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          played_on?: string
          score_a?: number | null
          score_b?: number | null
          sport?: string
          team_a?: string | null
          team_b?: string | null
          updated_at?: string
          updated_by?: string
          winner_side?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "casual_matches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "casual_matches_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      discipline_entries: {
        Row: {
          created_at: string
          discipline_id: string
          entry_id: string
          entry_kind: string
          season_id: string
          seed_position: number
        }
        Insert: {
          created_at?: string
          discipline_id: string
          entry_id: string
          entry_kind?: string
          season_id: string
          seed_position: number
        }
        Update: {
          created_at?: string
          discipline_id?: string
          entry_id?: string
          entry_kind?: string
          season_id?: string
          seed_position?: number
        }
        Relationships: [
          {
            foreignKeyName: "discipline_entries_discipline_id_season_id_fkey"
            columns: ["discipline_id", "season_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "discipline_entries_entry_id_entry_kind_fkey"
            columns: ["entry_id", "entry_kind"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "kind"]
          },
          {
            foreignKeyName: "discipline_entries_entry_id_season_id_fkey"
            columns: ["entry_id", "season_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "season_id"]
          },
        ]
      }
      discipline_teams: {
        Row: {
          created_at: string
          discipline_id: string
          entry_a: string
          entry_b: string
          id: string
          pair_size: number
          season_id: string
        }
        Insert: {
          created_at?: string
          discipline_id: string
          entry_a: string
          entry_b: string
          id?: string
          pair_size?: number
          season_id: string
        }
        Update: {
          created_at?: string
          discipline_id?: string
          entry_a?: string
          entry_b?: string
          id?: string
          pair_size?: number
          season_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "discipline_teams_discipline_id_entry_a_fkey"
            columns: ["discipline_id", "entry_a"]
            isOneToOne: true
            referencedRelation: "discipline_entries"
            referencedColumns: ["discipline_id", "entry_id"]
          },
          {
            foreignKeyName: "discipline_teams_discipline_id_entry_b_fkey"
            columns: ["discipline_id", "entry_b"]
            isOneToOne: true
            referencedRelation: "discipline_entries"
            referencedColumns: ["discipline_id", "entry_id"]
          },
          {
            foreignKeyName: "discipline_teams_discipline_id_pair_size_fkey"
            columns: ["discipline_id", "pair_size"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id", "pair_size"]
          },
          {
            foreignKeyName: "discipline_teams_discipline_id_season_id_fkey"
            columns: ["discipline_id", "season_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id", "season_id"]
          },
        ]
      }
      disciplines: {
        Row: {
          allows_draw: boolean
          config: Json
          created_at: string
          fixed_teams: boolean
          formato_default: Json
          has_masters: boolean
          id: string
          kind: string
          pair_size: number
          position: number
          rules_text: string
          season_id: string
          status: string
          weight: number
        }
        Insert: {
          allows_draw?: boolean
          config: Json
          created_at?: string
          fixed_teams?: boolean
          formato_default?: Json
          has_masters?: boolean
          id?: string
          kind: string
          pair_size?: number
          position?: number
          rules_text?: string
          season_id: string
          status?: string
          weight?: number
        }
        Update: {
          allows_draw?: boolean
          config?: Json
          created_at?: string
          fixed_teams?: boolean
          formato_default?: Json
          has_masters?: boolean
          id?: string
          kind?: string
          pair_size?: number
          position?: number
          rules_text?: string
          season_id?: string
          status?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "disciplines_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      entries: {
        Row: {
          created_at: string
          display_name: string
          id: string
          kind: string
          matchday_id: string | null
          player_id: string | null
          season_id: string
          seed_position: number | null
        }
        Insert: {
          created_at?: string
          display_name?: string
          id?: string
          kind: string
          matchday_id?: string | null
          player_id?: string | null
          season_id: string
          seed_position?: number | null
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          kind?: string
          matchday_id?: string | null
          player_id?: string | null
          season_id?: string
          seed_position?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "entries_guest_matchday"
            columns: ["matchday_id", "season_id"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "entries_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entries_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      friend_invites: {
        Row: {
          created_at: string
          player_id: string
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          player_id: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          player_id?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "friend_invites_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: true
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      friendships: {
        Row: {
          accepted_at: string | null
          created_at: string
          id: string
          player_a: string
          player_b: string
          requested_by: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          id?: string
          player_a: string
          player_b: string
          requested_by: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          id?: string
          player_a?: string
          player_b?: string
          requested_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "friendships_player_a_fkey"
            columns: ["player_a"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_player_b_fkey"
            columns: ["player_b"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      match_sets: {
        Row: {
          allows_draw: boolean
          fase: string
          games_a: number
          games_b: number
          id: string
          match_id: string
          set_number: number
        }
        Insert: {
          allows_draw?: boolean
          fase?: string
          games_a: number
          games_b: number
          id?: string
          match_id: string
          set_number: number
        }
        Update: {
          allows_draw?: boolean
          fase?: string
          games_a?: number
          games_b?: number
          id?: string
          match_id?: string
          set_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "match_sets_match_draw"
            columns: ["match_id", "allows_draw"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id", "allows_draw"]
          },
          {
            foreignKeyName: "match_sets_match_fase"
            columns: ["match_id", "fase"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id", "fase"]
          },
          {
            foreignKeyName: "match_sets_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "match_participants"
            referencedColumns: ["match_id"]
          },
          {
            foreignKeyName: "match_sets_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
        ]
      }
      matchday_player_goals: {
        Row: {
          entry_id: string
          goals: number
          matchday_id: string
          season_id: string
        }
        Insert: {
          entry_id: string
          goals: number
          matchday_id: string
          season_id: string
        }
        Update: {
          entry_id?: string
          goals?: number
          matchday_id?: string
          season_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matchday_player_goals_matchday_id_entry_id_season_id_fkey"
            columns: ["matchday_id", "entry_id", "season_id"]
            isOneToOne: false
            referencedRelation: "matchday_team_members"
            referencedColumns: ["matchday_id", "entry_id", "season_id"]
          },
        ]
      }
      matchday_scores: {
        Row: {
          entry_id: string
          matchday_id: string
          score: number
          season_id: string
          updated_at: string
        }
        Insert: {
          entry_id: string
          matchday_id: string
          score: number
          season_id: string
          updated_at?: string
        }
        Update: {
          entry_id?: string
          matchday_id?: string
          score?: number
          season_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "matchday_scores_entry_id_season_id_fkey"
            columns: ["entry_id", "season_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "matchday_scores_matchday_id_season_id_fkey"
            columns: ["matchday_id", "season_id"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id", "season_id"]
          },
        ]
      }
      matchday_team_members: {
        Row: {
          entry_id: string
          matchday_id: string
          season_id: string
          team: string
        }
        Insert: {
          entry_id: string
          matchday_id: string
          season_id: string
          team: string
        }
        Update: {
          entry_id?: string
          matchday_id?: string
          season_id?: string
          team?: string
        }
        Relationships: [
          {
            foreignKeyName: "matchday_team_members_entry_id_season_id_fkey"
            columns: ["entry_id", "season_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "matchday_team_members_matchday_id_season_id_fkey"
            columns: ["matchday_id", "season_id"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id", "season_id"]
          },
        ]
      }
      matchday_team_scores: {
        Row: {
          goals: number
          matchday_id: string
          season_id: string
          team: string
          updated_at: string
        }
        Insert: {
          goals: number
          matchday_id: string
          season_id: string
          team: string
          updated_at?: string
        }
        Update: {
          goals?: number
          matchday_id?: string
          season_id?: string
          team?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "matchday_team_scores_matchday_id_season_id_fkey"
            columns: ["matchday_id", "season_id"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id", "season_id"]
          },
        ]
      }
      matchdays: {
        Row: {
          allows_draw: boolean
          closed_at: string | null
          discipline_id: string
          formato: Json
          full_notified_at: string | null
          id: string
          kind: string
          match_format: Json | null
          number: number
          pair_size: number
          played_on: string | null
          season_id: string
          signup_cap: number | null
          status: string
        }
        Insert: {
          allows_draw?: boolean
          closed_at?: string | null
          discipline_id: string
          formato?: Json
          full_notified_at?: string | null
          id?: string
          kind?: string
          match_format?: Json | null
          number: number
          pair_size?: number
          played_on?: string | null
          season_id: string
          signup_cap?: number | null
          status?: string
        }
        Update: {
          allows_draw?: boolean
          closed_at?: string | null
          discipline_id?: string
          formato?: Json
          full_notified_at?: string | null
          id?: string
          kind?: string
          match_format?: Json | null
          number?: number
          pair_size?: number
          played_on?: string | null
          season_id?: string
          signup_cap?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "matchdays_discipline_draw"
            columns: ["discipline_id", "allows_draw"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id", "allows_draw"]
          },
          {
            foreignKeyName: "matchdays_discipline_season"
            columns: ["discipline_id", "season_id"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "matchdays_discipline_size"
            columns: ["discipline_id", "pair_size"]
            isOneToOne: false
            referencedRelation: "disciplines"
            referencedColumns: ["id", "pair_size"]
          },
          {
            foreignKeyName: "matchdays_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          allows_draw: boolean
          fase: string
          grupo: number
          id: string
          matchday_id: string
          pair_a: string
          pair_b: string
          round: number
        }
        Insert: {
          allows_draw?: boolean
          fase?: string
          grupo?: number
          id?: string
          matchday_id: string
          pair_a: string
          pair_b: string
          round: number
        }
        Update: {
          allows_draw?: boolean
          fase?: string
          grupo?: number
          id?: string
          matchday_id?: string
          pair_a?: string
          pair_b?: string
          round?: number
        }
        Relationships: [
          {
            foreignKeyName: "matches_matchday_draw"
            columns: ["matchday_id", "allows_draw"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id", "allows_draw"]
          },
          {
            foreignKeyName: "matches_matchday_id_fkey"
            columns: ["matchday_id"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_pair_a_matchday_id_fkey"
            columns: ["pair_a", "matchday_id"]
            isOneToOne: false
            referencedRelation: "pairs"
            referencedColumns: ["id", "matchday_id"]
          },
          {
            foreignKeyName: "matches_pair_b_matchday_id_fkey"
            columns: ["pair_b", "matchday_id"]
            isOneToOne: false
            referencedRelation: "pairs"
            referencedColumns: ["id", "matchday_id"]
          },
        ]
      }
      pair_locks: {
        Row: {
          entry_a: string
          entry_b: string
          id: string
          matchday_id: string
          season_id: string
        }
        Insert: {
          entry_a: string
          entry_b: string
          id?: string
          matchday_id: string
          season_id: string
        }
        Update: {
          entry_a?: string
          entry_b?: string
          id?: string
          matchday_id?: string
          season_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pair_locks_entry_a_season_id_fkey"
            columns: ["entry_a", "season_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "pair_locks_entry_b_season_id_fkey"
            columns: ["entry_b", "season_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "pair_locks_matchday_id_season_id_fkey"
            columns: ["matchday_id", "season_id"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id", "season_id"]
          },
        ]
      }
      pairs: {
        Row: {
          entry_a: string
          entry_b: string | null
          id: string
          matchday_id: string
          pair_size: number
          season_id: string
        }
        Insert: {
          entry_a: string
          entry_b?: string | null
          id?: string
          matchday_id: string
          pair_size?: number
          season_id: string
        }
        Update: {
          entry_a?: string
          entry_b?: string | null
          id?: string
          matchday_id?: string
          pair_size?: number
          season_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pairs_entry_a_season_id_fkey"
            columns: ["entry_a", "season_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "pairs_entry_b_season_id_fkey"
            columns: ["entry_b", "season_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "pairs_matchday_id_season_id_fkey"
            columns: ["matchday_id", "season_id"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id", "season_id"]
          },
          {
            foreignKeyName: "pairs_matchday_size"
            columns: ["matchday_id", "pair_size"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id", "pair_size"]
          },
        ]
      }
      players: {
        Row: {
          created_at: string
          discoverable: boolean
          display_name: string
          id: string
          user_id: string | null
          username: string | null
        }
        Insert: {
          created_at?: string
          discoverable?: boolean
          display_name: string
          id?: string
          user_id?: string | null
          username?: string | null
        }
        Update: {
          created_at?: string
          discoverable?: boolean
          display_name?: string
          id?: string
          user_id?: string | null
          username?: string | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_id?: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      season_seed_order: {
        Row: {
          created_at: string
          entry_id: string
          entry_kind: string
          season_id: string
          seed_position: number
        }
        Insert: {
          created_at?: string
          entry_id: string
          entry_kind?: string
          season_id: string
          seed_position: number
        }
        Update: {
          created_at?: string
          entry_id?: string
          entry_kind?: string
          season_id?: string
          seed_position?: number
        }
        Relationships: [
          {
            foreignKeyName: "season_seed_order_entry_id_entry_kind_fkey"
            columns: ["entry_id", "entry_kind"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "kind"]
          },
          {
            foreignKeyName: "season_seed_order_entry_id_season_id_fkey"
            columns: ["entry_id", "season_id"]
            isOneToOne: false
            referencedRelation: "entries"
            referencedColumns: ["id", "season_id"]
          },
        ]
      }
      seasons: {
        Row: {
          created_at: string
          created_by: string
          id: string
          invite_token: string
          name: string
          players_can_score: boolean
          rules_text: string
          rules_updated_at: string | null
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          invite_token?: string
          name: string
          players_can_score?: boolean
          rules_text?: string
          rules_updated_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          invite_token?: string
          name?: string
          players_can_score?: boolean
          rules_text?: string
          rules_updated_at?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      match_participants: {
        Row: {
          match_id: string | null
          matchday_id: string | null
          pair_id: string | null
          player_id: string | null
          side: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entries_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_matchday_id_fkey"
            columns: ["matchday_id"]
            isOneToOne: false
            referencedRelation: "matchdays"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_friend_invite: { Args: { p_token: string }; Returns: string }
      add_squad_seat: {
        Args: {
          p_before?: string
          p_disciplines?: string[]
          p_name: string
          p_season: string
        }
        Returns: string
      }
      cancel_matchday: { Args: { p_matchday: string }; Returns: undefined }
      choose_my_username: { Args: { p_username: string }; Returns: string }
      claim_creator_seat: { Args: { p_entry: string }; Returns: undefined }
      claim_seat: {
        Args: { p_entry: string; p_token: string }
        Returns: string
      }
      close_matchday: {
        Args: { p_awards: Json; p_matchday: string }
        Returns: undefined
      }
      create_discipline_masters: {
        Args: { p_discipline: string; p_played_on: string }
        Returns: string
      }
      create_discipline_team: {
        Args: {
          p_discipline: string
          p_entry_a: string
          p_entry_b: string
          p_season: string
        }
        Returns: string
      }
      create_masters: {
        Args: { p_played_on: string; p_season: string }
        Returns: string
      }
      delete_my_account: { Args: never; Returns: undefined }
      friend_invite_preview: {
        Args: { p_token: string }
        Returns: {
          display_name: string
          inviter_id: string
          relation: string
        }[]
      }
      is_casual_participant: { Args: { p_match: string }; Returns: boolean }
      is_participant: { Args: { p_season: string }; Returns: boolean }
      is_season_admin: { Args: { p_season: string }; Returns: boolean }
      match_is_open: { Args: { p_match: string }; Returns: boolean }
      match_season: { Args: { p_match: string }; Returns: string }
      matchday_discipline: { Args: { p_matchday: string }; Returns: string }
      matchday_phase: { Args: { p_matchday: string }; Returns: string }
      matchday_score_is_open: {
        Args: { p_entry: string; p_matchday: string }
        Returns: boolean
      }
      matchday_season: { Args: { p_matchday: string }; Returns: string }
      matchday_team_score_is_open: {
        Args: { p_matchday: string }
        Returns: boolean
      }
      matchday_teams_editable: {
        Args: { p_matchday: string }
        Returns: boolean
      }
      my_discoverable: { Args: never; Returns: boolean }
      my_friend_invite: { Args: never; Returns: string }
      my_player_id: { Args: never; Returns: string }
      my_username: { Args: never; Returns: string }
      open_matchday: { Args: { p_matchday: string }; Returns: undefined }
      player_display_names: {
        Args: { p_ids: string[] }
        Returns: {
          display_name: string
          id: string
        }[]
      }
      player_profile: {
        Args: { p_player: string }
        Returns: {
          display_name: string
          has_account: boolean
          id: string
          username: string
        }[]
      }
      players_can_score: { Args: { p_season: string }; Returns: boolean }
      players_with_account: {
        Args: { p_ids: string[] }
        Returns: {
          id: string
        }[]
      }
      promote_guest: {
        Args: { p_before?: string; p_entry: string }
        Returns: undefined
      }
      redraft_matchday: { Args: { p_matchday: string }; Returns: undefined }
      regenerate_invite_token: { Args: { p_season: string }; Returns: string }
      remove_squad_seat: { Args: { p_entry: string }; Returns: undefined }
      reopen_matchday: { Args: { p_matchday: string }; Returns: undefined }
      rotate_friend_invite: { Args: never; Returns: string }
      save_casual_match: {
        Args: {
          p_id: string
          p_played_on: string
          p_players: Json
          p_score_a: number
          p_score_b: number
          p_sets: Json
          p_sport: string
          p_team_a: string
          p_team_b: string
          p_winner_side: string
        }
        Returns: string
      }
      save_player_goals: {
        Args: { p_goals: Json; p_matchday: string }
        Returns: undefined
      }
      search_players_by_username: {
        Args: { p_query: string }
        Returns: {
          display_name: string
          id: string
          username: string
        }[]
      }
      season_invite: {
        Args: { p_token: string }
        Returns: {
          admin_name: string
          claimed: boolean
          disciplines: string[]
          display_name: string
          entry_id: string
          season_id: string
          season_name: string
          seed_position: number
          squad_size: number
        }[]
      }
      season_invite_token: { Args: { p_season: string }; Returns: string }
      season_public_formats: {
        Args: { p_season: string }
        Returns: {
          allows_draw: boolean
          config: Json
          fixed_teams: boolean
          formato_default: Json
          has_masters: boolean
          kind: string
          pair_size: number
          rules_text: string
        }[]
      }
      season_public_rules: {
        Args: { p_season: string }
        Returns: {
          admin_name: string
          config: Json
          name: string
          rules_text: string
          rules_updated_at: string
        }[]
      }
      set_my_attendance: {
        Args: { p_matchday: string; p_status: string }
        Returns: undefined
      }
      set_my_discoverable: {
        Args: { p_discoverable: boolean }
        Returns: boolean
      }
      shift_season_seeds_up: {
        Args: { p_from: number; p_season: string }
        Returns: undefined
      }
      shift_seeds_up: {
        Args: { p_discipline: string; p_from: number }
        Returns: undefined
      }
      take_full_notice: {
        Args: { p_matchday: string }
        Returns: {
          auth: string
          discipline_id: string
          endpoint: string
          matchday_number: number
          p256dh: string
          season_id: string
          season_name: string
          signup_cap: number
        }[]
      }
      transfer_season_admin: {
        Args: { p_entry: string; p_season: string }
        Returns: undefined
      }
      unlink_seat: { Args: { p_entry: string }; Returns: undefined }
      username_available: { Args: { p_username: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

