export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      calendar_feed_tokens: {
        Row: {
          created_at: string
          token: string
          user_id: string
        }
        Insert: {
          created_at?: string
          token?: string
          user_id: string
        }
        Update: {
          created_at?: string
          token?: string
          user_id?: string
        }
        Relationships: []
      }
      events: {
        Row: {
          all_day: boolean
          created_at: string
          created_by: string
          deleted_at: string | null
          description: string | null
          ends_at: string
          google_calendar_id: string | null
          google_event_id: string | null
          id: string
          is_template: boolean
          location_lat: number | null
          location_lng: number | null
          location_place_id: string | null
          location_text: string | null
          recurrence_count: number | null
          recurrence_freq: string | null
          recurrence_interval: number
          recurrence_until: string | null
          series_id: string | null
          starts_at: string
          title: string
          unit_id: string
        }
        Insert: {
          all_day?: boolean
          created_at?: string
          created_by: string
          deleted_at?: string | null
          description?: string | null
          ends_at: string
          google_calendar_id?: string | null
          google_event_id?: string | null
          id?: string
          is_template?: boolean
          location_lat?: number | null
          location_lng?: number | null
          location_place_id?: string | null
          location_text?: string | null
          recurrence_count?: number | null
          recurrence_freq?: string | null
          recurrence_interval?: number
          recurrence_until?: string | null
          series_id?: string | null
          starts_at: string
          title: string
          unit_id: string
        }
        Update: {
          all_day?: boolean
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          description?: string | null
          ends_at?: string
          google_calendar_id?: string | null
          google_event_id?: string | null
          id?: string
          is_template?: boolean
          location_lat?: number | null
          location_lng?: number | null
          location_place_id?: string | null
          location_text?: string | null
          recurrence_count?: number | null
          recurrence_freq?: string | null
          recurrence_interval?: number
          recurrence_until?: string | null
          series_id?: string | null
          starts_at?: string
          title?: string
          unit_id?: string
        }
        Relationships: []
      }
      expense_categories: {
        Row: {
          created_at: string
          id: string
          name: string
          unit_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          unit_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_categories_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_edit_undos: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          new_series: string | null
          rows: Json
          splits: Json
          unit_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          new_series?: string | null
          rows: Json
          splits: Json
          unit_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          new_series?: string | null
          rows?: Json
          splits?: Json
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_edit_undos_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_splits: {
        Row: {
          expense_id: string
          id: string
          is_template: boolean
          percentage: number
          unit_id: string
          user_id: string
        }
        Insert: {
          expense_id: string
          id?: string
          is_template?: boolean
          percentage: number
          unit_id: string
          user_id: string
        }
        Update: {
          expense_id?: string
          id?: string
          is_template?: boolean
          percentage?: number
          unit_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_splits_expense_id_fkey"
            columns: ["expense_id"]
            isOneToOne: false
            referencedRelation: "expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expense_splits_family_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category: string | null
          created_at: string
          created_by: string
          currency: string
          deleted_at: string | null
          description: string
          expense_date: string
          id: string
          is_template: boolean
          next_occurrence_at: string | null
          occurrence_index: number
          paid_by: string
          recurrence_count: number | null
          recurrence_freq: string | null
          recurrence_interval: number
          recurrence_start: string | null
          recurrence_until: string | null
          series_id: string | null
          status: string
          unit_id: string
        }
        Insert: {
          amount: number
          category?: string | null
          created_at?: string
          created_by: string
          currency?: string
          deleted_at?: string | null
          description: string
          expense_date?: string
          id?: string
          is_template?: boolean
          next_occurrence_at?: string | null
          occurrence_index?: number
          paid_by: string
          recurrence_count?: number | null
          recurrence_freq?: string | null
          recurrence_interval?: number
          recurrence_start?: string | null
          recurrence_until?: string | null
          series_id?: string | null
          status?: string
          unit_id: string
        }
        Update: {
          amount?: number
          category?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          deleted_at?: string | null
          description?: string
          expense_date?: string
          id?: string
          is_template?: boolean
          next_occurrence_at?: string | null
          occurrence_index?: number
          paid_by?: string
          recurrence_count?: number | null
          recurrence_freq?: string | null
          recurrence_interval?: number
          recurrence_start?: string | null
          recurrence_until?: string | null
          series_id?: string | null
          status?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_family_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      google_oauth_tokens: {
        Row: {
          access_token: string | null
          calendar_id: string | null
          created_at: string
          expires_at: string | null
          refresh_token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          access_token?: string | null
          calendar_id?: string | null
          created_at?: string
          expires_at?: string | null
          refresh_token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string | null
          calendar_id?: string | null
          created_at?: string
          expires_at?: string | null
          refresh_token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      list_items: {
        Row: {
          checked: boolean
          content: string
          created_at: string
          created_by: string
          deleted_at: string | null
          id: string
          list_id: string
          task_id: string | null
          unit_id: string
        }
        Insert: {
          checked?: boolean
          content: string
          created_at?: string
          created_by: string
          deleted_at?: string | null
          id?: string
          list_id: string
          task_id?: string | null
          unit_id: string
        }
        Update: {
          checked?: boolean
          content?: string
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          id?: string
          list_id?: string
          task_id?: string | null
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "list_items_family_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "list_items_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "lists"
            referencedColumns: ["id"]
          },
        ]
      }
      lists: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          id: string
          kind: string
          title: string
          unit_id: string
        }
        Insert: {
          created_at?: string
          created_by: string
          deleted_at?: string | null
          id?: string
          kind?: string
          title: string
          unit_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          id?: string
          kind?: string
          title?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lists_family_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          email: string
          id: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          email: string
          id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string
          id?: string
        }
        Relationships: []
      }
      reminders: {
        Row: {
          assigned_to: string | null
          completed_at: string | null
          created_at: string
          created_by: string
          deleted_at: string | null
          due_at: string | null
          id: string
          is_template: boolean
          list_item_id: string | null
          notes: string | null
          occurrence_index: number
          recurrence_count: number | null
          recurrence_freq: string | null
          recurrence_interval: number
          recurrence_until: string | null
          series_id: string | null
          title: string
          unit_id: string
        }
        Insert: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by: string
          deleted_at?: string | null
          due_at?: string | null
          id?: string
          is_template?: boolean
          list_item_id?: string | null
          notes?: string | null
          occurrence_index?: number
          recurrence_count?: number | null
          recurrence_freq?: string | null
          recurrence_interval?: number
          recurrence_until?: string | null
          series_id?: string | null
          title: string
          unit_id: string
        }
        Update: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          due_at?: string | null
          id?: string
          is_template?: boolean
          list_item_id?: string | null
          notes?: string | null
          occurrence_index?: number
          recurrence_count?: number | null
          recurrence_freq?: string | null
          recurrence_interval?: number
          recurrence_until?: string | null
          series_id?: string | null
          title?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminders_family_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_invites: {
        Row: {
          created_at: string
          email: string | null
          id: string
          invited_by: string
          status: string
          unit_id: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          invited_by: string
          status?: string
          unit_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          invited_by?: string
          status?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_invites_family_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_members: {
        Row: {
          id: string
          joined_at: string
          role: Database["public"]["Enums"]["unit_role"]
          unit_id: string
          user_id: string
        }
        Insert: {
          id?: string
          joined_at?: string
          role?: Database["public"]["Enums"]["unit_role"]
          unit_id: string
          user_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          role?: Database["public"]["Enums"]["unit_role"]
          unit_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_members_family_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          created_at: string
          created_by: string
          default_currency: string
          default_timezone: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          created_by: string
          default_currency?: string
          default_timezone?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string
          default_currency?: string
          default_timezone?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invite: { Args: { _invite_id: string }; Returns: undefined }
      accept_invite_by_token: { Args: { _token: string }; Returns: string }
      add_expense_category: {
        Args: { _name: string; _unit_id: string }
        Returns: string
      }
      add_unit_member: {
        Args: { _role?: string; _unit_id: string; _user_id: string }
        Returns: undefined
      }
      check_category_name: { Args: { _name: string }; Returns: string }
      convert_list_item_to_task: {
        Args: { _due_at: string; _item_id: string }
        Returns: string
      }
      create_recurring_expense: {
        Args: {
          _amount: number
          _category: string
          _count: number
          _currency: string
          _description: string
          _expense_date: string
          _freq: string
          _interval: number
          _paid_by: string
          _splits: Json
          _unit_id: string
          _until: string
        }
        Returns: string
      }
      create_unit: {
        Args: { _name: string }
        Returns: {
          created_at: string
          created_by: string
          default_currency: string
          default_timezone: string
          id: string
          name: string
        }
        SetofOptions: {
          from: "*"
          to: "units"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_expense_category: { Args: { _id: string }; Returns: string[] }
      edit_expense_series: {
        Args: {
          _expense_date: string
          _expense_id: string
          _fields: Json
          _rule: Json
          _scope: string
          _splits: Json
        }
        Returns: string
      }
      expense_occurrence_at: {
        Args: {
          _freq: string
          _interval: number
          _n: number
          _start: string
          _tz: string
        }
        Returns: string
      }
      invite_unit_names: {
        Args: never
        Returns: {
          invite_id: string
          unit_name: string
        }[]
      }
      is_unit_member: { Args: { _unit_id: string }; Returns: boolean }
      is_unit_owner: { Args: { _unit_id: string }; Returns: boolean }
      materialize_due_expenses: { Args: never; Returns: number }
      materialize_expense_series: {
        Args: { _template: string }
        Returns: number
      }
      my_calendar_feed_token: { Args: never; Returns: string }
      next_occurrence: {
        Args: { _freq: string; _from: string; _interval: number }
        Returns: string
      }
      regenerate_calendar_feed_token: { Args: never; Returns: string }
      rename_expense_category: {
        Args: { _id: string; _merge?: boolean; _name: string }
        Returns: undefined
      }
      rename_list: { Args: { _id: string; _title: string }; Returns: undefined }
      restore_event: { Args: { _id: string }; Returns: undefined }
      restore_expense: { Args: { _id: string }; Returns: undefined }
      restore_expense_category: {
        Args: { _expense_ids: string[]; _name: string; _unit_id: string }
        Returns: undefined
      }
      restore_expenses: { Args: { _ids: string[] }; Returns: undefined }
      restore_list: { Args: { _id: string }; Returns: undefined }
      restore_list_item: { Args: { _id: string }; Returns: undefined }
      restore_reminder: { Args: { _id: string }; Returns: undefined }
      soft_delete_event: { Args: { _id: string }; Returns: undefined }
      soft_delete_expense: { Args: { _id: string }; Returns: undefined }
      soft_delete_expenses_future: {
        Args: { _from: string; _series: string }
        Returns: string[]
      }
      soft_delete_list: { Args: { _id: string }; Returns: undefined }
      soft_delete_list_item: { Args: { _id: string }; Returns: undefined }
      soft_delete_reminder: { Args: { _id: string }; Returns: undefined }
      soft_delete_reminders_future: {
        Args: { _from: string; _series: string }
        Returns: number
      }
      soft_delete_series_event: {
        Args: { _series: string }
        Returns: undefined
      }
      soft_delete_series_expense: {
        Args: { _series: string }
        Returns: string[]
      }
      soft_delete_series_reminder: {
        Args: { _series: string }
        Returns: undefined
      }
      undo_expense_edit: { Args: { _undo: string }; Returns: undefined }
      update_reminders_future: {
        Args: { _all?: boolean; _from: string; _patch: Json; _series: string }
        Returns: number
      }
    }
    Enums: {
      unit_role: "owner" | "member"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      unit_role: ["owner", "member"],
    },
  },
} as const
