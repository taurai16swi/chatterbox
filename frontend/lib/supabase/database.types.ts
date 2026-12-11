export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type MessageKind = "text" | "sticker" | "location" | "view_once" | "contact";
export type StoryVisibility = "everyone" | "contacts" | "followers" | "following" | "nobody";
export type CallMediaKind = "audio" | "video";
export type CallStatus = "ringing" | "accepted" | "declined" | "ended";

export type ProfileRow = {
  id: string;
  display_name: string;
  chatter_tag: string | null;
  chatter_tag_updated_at: string;
  avatar_path: string | null;
  about: string;
  links: string[];
  created_at: string;
  updated_at: string;
};

export type ConversationSummary = {
  conversation_id: string;
  conversation_type: "direct" | "group";
  title: string | null;
  updated_at: string;
  other_user_id: string | null;
  other_display_name: string | null;
  other_chatter_tag: string | null;
  other_avatar_path: string | null;
  other_avatar_url?: string | null;
  last_message_id: string | null;
  last_message_body: string | null;
  last_message_sender_id: string | null;
  last_message_created_at: string | null;
  unread_count: number;
  muted_until?: string | null;
  archived_at?: string | null;
  cleared_at?: string | null;
  message_expiry_seconds?: number | null;
  incognito_mode?: boolean;
};

export type ConversationAccentColor =
  | "#5B4BDB"
  | "#147D92"
  | "#C44569"
  | "#B56B16"
  | "#36845B"
  | "#455A7A";

export type ConversationBackground = "plain" | "mist" | "lavender" | "sand" | "night";

export type ConversationPreference = {
  conversation_id: string;
  user_id: string;
  accent_color: ConversationAccentColor;
  background: ConversationBackground;
  updated_at: string;
};

export type ProfileSocialInfo = {
  user_id: string;
  display_name: string;
  chatter_tag: string | null;
  about: string;
  avatar_path: string | null;
  avatar_url?: string | null;
  follower_count: number;
  following_count: number;
  is_following: boolean;
};

export type ProfileFollowStatus = "none" | "requested" | "received" | "following" | "unavailable";

export type ProfileDetails = Omit<ProfileSocialInfo, "follower_count" | "following_count"> & {
  follower_count: number | null;
  following_count: number | null;
  follow_status: ProfileFollowStatus;
  follow_request_id: string | null;
  social_available: boolean;
  follow_available: boolean;
  can_view_connections: boolean;
};

export type ProfileConnection = {
  user_id: string;
  display_name: string;
  chatter_tag: string | null;
  avatar_path: string | null;
  avatar_url?: string | null;
};

export type FollowRequestRow = {
  request_id: string;
  from_user_id: string;
  from_display_name: string;
  from_chatter_tag: string | null;
  to_user_id: string;
  to_display_name: string;
  to_chatter_tag: string | null;
  direction: "incoming" | "outgoing";
  created_at: string;
};

export type GroupMemberRow = {
  user_id: string;
  display_name: string;
  chatter_tag: string | null;
  role: "owner" | "admin" | "member";
  joined_at: string;
};

export type ConversationEventRow = {
  id: string;
  conversation_id: string;
  message_id: string;
  created_by: string;
  title: string;
  description: string;
  location: string;
  starts_at: string;
  created_at: string;
};

export type CustomEmojiRow = {
  id: string;
  owner_id: string;
  name: string;
  image_path: string;
  mime_type: string;
  file_size: number;
  created_at: string;
};

export type UserStoryRow = {
  id: string;
  user_id: string;
  caption: string;
  media_path: string | null;
  media_mime_type: string | null;
  media_size: number | null;
  created_at: string;
  expires_at: string;
  audience_mode: "default" | "everyone" | "selected";
};

export type PostRow = {
  id: string;
  user_id: string;
  post_type: "post" | "reel" | "article";
  caption: string;
  media_path: string | null;
  media_mime_type: string | null;
  media_size: number | null;
  article_title: string | null;
  article_body: string | null;
  article_links: string[];
  audience: "everyone" | "selected";
  hide_like_count: boolean;
  archived_at: string | null;
  created_at: string;
};

export type ChannelRow = {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  description: string;
  avatar_path: string | null;
  banner_path: string | null;
  created_at: string;
  updated_at: string;
};

export type ChannelPostRow = {
  id: string;
  channel_id: string;
  author_id: string;
  body: string;
  image_paths: string[];
  created_at: string;
  updated_at: string;
};

export type PostCommentRow = {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
};

export type CallHistoryRow = {
  id: string;
  call_id: string;
  user_id: string;
  peer_id: string;
  direction: "incoming" | "outgoing";
  media_kind: CallMediaKind;
  status: "ended" | "declined" | "missed";
  started_at: string;
  accepted_at: string | null;
  ended_at: string;
  duration_seconds: number;
};

export type CallSessionRow = {
  id: string;
  conversation_id: string;
  conference_id: string | null;
  caller_id: string;
  callee_id: string;
  media_kind: CallMediaKind;
  status: CallStatus;
  created_at: string;
  accepted_at: string | null;
  expires_at: string;
};

export type CallSignalRow = {
  id: string;
  call_id: string;
  sender_id: string;
  signal_type: "offer" | "answer" | "candidate";
  payload: Json;
  created_at: string;
};

export type UserNotificationRow = {
  notification_id: string;
  actor_id: string | null;
  actor_display_name: string | null;
  actor_chatter_tag: string | null;
  notification_type: "message" | "story_reply" | "contact_request" | "story_reaction";
  conversation_id: string | null;
  contact_request_id: string | null;
  story_id: string | null;
  reaction: string | null;
  created_at: string;
  read_at: string | null;
};

export type KylePreferenceRow = {
  user_id: string;
  ai_data_consent_at: string | null;
  memory_enabled: boolean;
  memory_notes: string;
  created_at: string;
  updated_at: string;
};

export type KyleConversationRow = {
  id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

export type KyleMessageRow = {
  id: string;
  conversation_id: string;
  user_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
  reply_to_message_id: string | null;
};

export type KyleDailyUsageRow = {
  user_id: string;
  usage_date: string;
  request_count: number;
  updated_at: string;
};

type Table<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      kyle_preferences: Table<
        KylePreferenceRow,
        Omit<KylePreferenceRow, "created_at" | "updated_at"> & Partial<Pick<KylePreferenceRow, "created_at" | "updated_at">>,
        Partial<Pick<KylePreferenceRow, "ai_data_consent_at" | "memory_enabled" | "memory_notes" | "updated_at">>
      >;
      kyle_conversations: Table<
        KyleConversationRow,
        Omit<KyleConversationRow, "id" | "created_at" | "updated_at"> & Partial<Pick<KyleConversationRow, "id" | "created_at" | "updated_at">>,
        Partial<Pick<KyleConversationRow, "title" | "updated_at">>
      >;
      kyle_messages: Table<
        KyleMessageRow,
        Omit<KyleMessageRow, "id" | "created_at" | "reply_to_message_id"> & Partial<Pick<KyleMessageRow, "id" | "created_at" | "reply_to_message_id">>,
        Partial<Pick<KyleMessageRow, "content" | "reply_to_message_id">>
      >;
      kyle_daily_usage: Table<KyleDailyUsageRow, never, never>;
      profiles: Table<
        ProfileRow,
        Partial<ProfileRow> & { id: string },
        Partial<ProfileRow>
      >;
      posts: Table<PostRow,
        Omit<PostRow, "created_at" | "user_id" | "media_path" | "media_mime_type" | "media_size" | "article_title" | "article_body" | "article_links" | "archived_at">
          & Partial<Pick<PostRow, "user_id" | "media_path" | "media_mime_type" | "media_size" | "article_title" | "article_body" | "article_links" | "archived_at">>
          & { created_at?: string },
        Partial<Pick<PostRow, "caption" | "hide_like_count" | "media_path" | "media_mime_type" | "media_size" | "article_title" | "article_body" | "article_links" | "archived_at">>>;
      channels: Table<ChannelRow,
        Omit<ChannelRow, "id" | "created_at" | "updated_at"> & Partial<Pick<ChannelRow, "id" | "created_at" | "updated_at">>,
        Partial<Pick<ChannelRow, "name" | "description" | "avatar_path" | "banner_path" | "updated_at">>>;
      channel_followers: Table<
        { channel_id: string; user_id: string; created_at: string },
        { channel_id: string; user_id: string; created_at?: string },
        never
      >;
      channel_posts: Table<ChannelPostRow,
        Omit<ChannelPostRow, "id" | "created_at" | "updated_at"> & Partial<Pick<ChannelPostRow, "id" | "created_at" | "updated_at">>,
        Partial<Pick<ChannelPostRow, "body" | "image_paths" | "updated_at">>>;
      post_comments: Table<PostCommentRow, Omit<PostCommentRow, "id" | "created_at"> & { id?: string; created_at?: string }, never>;
      post_audience: Table<{ post_id: string; user_id: string; created_at: string }, { post_id: string; user_id: string }, Record<string, never>>;
      post_likes: Table<{ post_id: string; user_id: string; created_at: string }, { post_id: string; user_id: string }, Record<string, never>>;
      saved_posts: Table<{ post_id: string; user_id: string; created_at: string }, { post_id: string; user_id: string }, Record<string, never>>;
      conversation_typing: Table<{ conversation_id: string; user_id: string; typing_until: string }, { conversation_id: string; user_id: string; typing_until: string }, Partial<{ typing_until: string }>>;
      call_history: Table<CallHistoryRow, never, never>;
      user_settings: Table<
        {
          user_id: string;
          theme: "system" | "light" | "dark";
          last_seen_visibility: "everyone" | "contacts" | "nobody";
          online_visibility: "everyone" | "contacts" | "nobody";
          profile_photo_visibility: "everyone" | "contacts" | "nobody";
          about_visibility: "everyone" | "contacts" | "nobody";
          read_receipts_enabled: boolean;
          created_at: string;
          updated_at: string;
          message_expiry_seconds: number | null;
          incognito_mode: boolean;
          story_visibility: StoryVisibility;
        },
        { user_id: string; story_visibility?: StoryVisibility },
        Partial<{ story_visibility: StoryVisibility }>
      >;
      contacts: Table<
        { user_a_id: string; user_b_id: string; created_at: string },
        { user_a_id: string; user_b_id: string },
        Record<string, never>
      >;
      contact_requests: Table<
        {
          id: string;
          from_user_id: string;
          to_user_id: string;
          status: "pending" | "accepted" | "declined";
          created_at: string;
          updated_at: string;
        },
        { from_user_id: string; to_user_id: string },
        { status: "accepted" | "declined" }
      >;
      user_presence_sessions: Table<
        { user_id: string; session_id: string; is_active: boolean; heartbeat_at: string; last_seen_at: string | null },
        { user_id: string; session_id: string; is_active?: boolean; heartbeat_at?: string; last_seen_at?: string | null },
        Partial<{ is_active: boolean; heartbeat_at: string; last_seen_at: string | null }>
      >;
      conversations: Table<
        {
          id: string;
          type: "direct" | "group";
          title: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          message_expiry_seconds: number | null;
          incognito_mode: boolean;
        },
        { id?: string; type: "direct" | "group"; title?: string | null; created_by?: string | null },
        Partial<{ type: "direct" | "group"; title: string | null }>
      >;
      conversation_members: Table<
        {
          conversation_id: string;
          user_id: string;
          role: "owner" | "admin" | "member";
          joined_at: string;
          left_at: string | null;
          last_read_at: string | null;
          archived_at: string | null;
          muted_until: string | null;
          cleared_at: string | null;
        },
        { conversation_id: string; user_id: string },
        Record<string, never>
      >;
      conversation_preferences: Table<
        ConversationPreference,
        {
          conversation_id: string;
          user_id: string;
          accent_color?: ConversationAccentColor;
          background?: ConversationBackground;
        },
        Partial<Pick<ConversationPreference, "accent_color" | "background">>
      >;
      user_follows: Table<
        { follower_id: string; followed_id: string; created_at: string },
        { follower_id: string; followed_id: string },
        Record<string, never>
      >;
      user_follow_requests: Table<
        { id: string; from_user_id: string; to_user_id: string; status: "pending" | "accepted" | "declined"; created_at: string; updated_at: string },
        { from_user_id: string; to_user_id: string },
        Partial<{ status: "pending" | "accepted" | "declined" }>
      >;
      messages: Table<
        {
          id: string;
          conversation_id: string;
          sender_id: string | null;
          client_message_id: string;
          body: string;
          created_at: string;
          edited_at: string | null;
          deleted_at: string | null;
          reply_to_message_id: string | null;
          story_reply_to_id: string | null;
          attachment_path: string | null;
          attachment_name: string | null;
          attachment_mime_type: string | null;
          attachment_size: number | null;
          expires_at: string | null;
          message_kind: MessageKind;
          metadata: Json;
        },
        {
          conversation_id: string;
          sender_id: string;
          client_message_id: string;
          body: string;
          reply_to_message_id?: string | null;
          story_reply_to_id?: string | null;
          attachment_path?: string | null;
          attachment_name?: string | null;
          attachment_mime_type?: string | null;
          attachment_size?: number | null;
          expires_at?: string | null;
          message_kind?: MessageKind;
          metadata?: Json;
        },
        Partial<{ body: string; deleted_at: string | null; message_kind: MessageKind; metadata: Json }>
      >;
      view_once_message_payloads: Table<
        { message_id: string; body: string; attachment_path: string | null; attachment_name: string | null; attachment_mime_type: string | null; attachment_size: number | null; created_at: string },
        { message_id: string; body?: string; attachment_path?: string | null; attachment_name?: string | null; attachment_mime_type?: string | null; attachment_size?: number | null; created_at?: string },
        Partial<{ body: string; attachment_path: string | null; attachment_name: string | null; attachment_mime_type: string | null; attachment_size: number | null }>
      >;
      view_once_message_receipts: Table<
        { message_id: string; viewer_id: string; opened_at: string },
        { message_id: string; viewer_id: string; opened_at?: string },
        Record<string, never>
      >;
      message_receipts: Table<
        {
          conversation_id: string;
          message_id: string;
          user_id: string;
          delivered_at: string | null;
          read_at: string | null;
        },
        {
          conversation_id: string;
          message_id: string;
          user_id: string;
          delivered_at?: string | null;
          read_at?: string | null;
        },
        Partial<{ delivered_at: string | null; read_at: string | null }>
      >;
      message_reactions: Table<
        {
          conversation_id: string;
          message_id: string;
          user_id: string;
          reaction: string;
          created_at: string;
          removed_at: string | null;
        },
        {
          conversation_id: string;
          message_id: string;
          user_id: string;
          reaction: string;
          removed_at?: string | null;
        },
        Partial<{ removed_at: string | null }>
      >;
      conversation_events: Table<
        ConversationEventRow,
        Partial<ConversationEventRow> & {
          conversation_id: string;
          message_id: string;
          created_by: string;
          title: string;
          starts_at: string;
        },
        Partial<ConversationEventRow>
      >;
      custom_emojis: Table<
        CustomEmojiRow,
        Partial<CustomEmojiRow> & {
          owner_id: string;
          name: string;
          image_path: string;
          mime_type: string;
          file_size: number;
        },
        Partial<CustomEmojiRow>
      >;
      user_stories: Table<
        UserStoryRow,
        Partial<UserStoryRow> & { user_id: string },
        Record<string, never>
      >;
      user_story_audience: Table<{ story_id: string; user_id: string; created_at: string }, { story_id: string; user_id: string }, Record<string, never>>;
      call_sessions: Table<CallSessionRow, never, never>;
      call_signals: Table<
        CallSignalRow,
        { call_id: string; sender_id: string; signal_type: CallSignalRow["signal_type"]; payload: Json },
        never
      >;
      story_views: Table<
        { story_id: string; viewer_id: string; viewed_at: string },
        { story_id: string; viewer_id: string },
        Record<string, never>
      >;
      story_reactions: Table<
        { story_id: string; reactor_id: string; reaction: string; created_at: string },
        { story_id: string; reactor_id: string; reaction: string },
        Record<string, never>
      >;
      user_notifications: Table<
        {
          id: string;
          recipient_id: string;
          actor_id: string | null;
          notification_type: UserNotificationRow["notification_type"];
          conversation_id: string | null;
          message_id: string | null;
          contact_request_id: string | null;
          story_id: string | null;
          reaction: string | null;
          created_at: string;
          read_at: string | null;
        },
        Record<string, never>,
        Record<string, never>
      >;
    };
    Views: Record<string, never>;
    Functions: {
      record_reel_view: { Args: { target_post_id: string }; Returns: boolean };
      list_visible_reel_view_counts: { Args: { requested_post_ids: string[] }; Returns: Array<{ post_id: string; view_count: number }> };
      consume_kyle_daily_request: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      search_profiles: {
        Args: { search_prefix: string; result_limit?: number };
        Returns: Array<{
          id: string;
          display_name: string;
          chatter_tag: string;
          avatar_path: string | null;
          about: string;
        }>;
      };
      get_profile_social: {
        Args: { target_user_id: string };
        Returns: ProfileSocialInfo[];
      };
      set_profile_follow: {
        Args: { target_user_id: string; should_follow: boolean };
        Returns: boolean;
      };
      get_profile_follow_state: {
        Args: { target_user_id: string };
        Returns: Array<{ status: "none" | "requested" | "received" | "following"; request_id: string | null }>;
      };
      request_profile_follow: { Args: { target_user_id: string }; Returns: string | null };
      cancel_profile_follow_request: { Args: { target_user_id: string }; Returns: boolean };
      unfollow_profile: { Args: { target_user_id: string }; Returns: boolean };
      respond_profile_follow_request: {
        Args: { target_request_id: string; should_accept: boolean };
        Returns: string;
      };
      list_my_follow_requests: { Args: Record<string, never>; Returns: FollowRequestRow[] };
      list_my_following: { Args: Record<string, never>; Returns: Array<{ user_id: string }> };
      can_view_profile_connections: {
        Args: { target_user_id: string };
        Returns: boolean;
      };
      list_profile_connections: {
        Args: {
          target_user_id: string;
          list_type: string;
          requested_limit?: number;
          requested_offset?: number;
        };
        Returns: Array<{
          user_id: string;
          display_name: string;
          chatter_tag: string | null;
          avatar_path: string | null;
        }>;
      };
      set_conversation_muted: { Args: { target_conversation_id: string; requested_muted: boolean }; Returns: boolean };
      set_conversation_archived: { Args: { target_conversation_id: string; requested_archived: boolean }; Returns: boolean };
      clear_conversation_history: { Args: { target_conversation_id: string }; Returns: string };
      set_conversation_message_behavior: {
        Args: { target_conversation_id: string; requested_expiry_seconds: number | null; requested_incognito_mode: boolean };
        Returns: Array<{ message_expiry_seconds: number | null; incognito_mode: boolean }>;
      };
      purge_expired_chat_messages: { Args: { target_conversation_id: string }; Returns: number };
      exit_incognito_conversation: { Args: { target_conversation_id: string }; Returns: number };
      create_conversation: {
        Args: {
          requested_type: "direct" | "group";
          requested_title: string | null;
          requested_member_ids: string[];
        };
        Returns: string;
      };
      list_conversation_members: {
        Args: { target_conversation_id: string };
        Returns: Array<{
          user_id: string;
          display_name: string;
          chatter_tag: string | null;
        }>;
      };
      upsert_my_presence: {
        Args: { requested_session_id: string; requested_active: boolean };
        Returns: string;
      };
      list_conversation_presence: {
        Args: { target_conversation_id: string };
        Returns: Array<{ user_id: string; presence_status: "online" | "offline" | "hidden"; last_seen_at: string | null }>;
      };
      create_view_once_message: {
        Args: {
          target_conversation_id: string;
          requested_client_message_id: string;
          requested_body: string;
          requested_attachment_path?: string | null;
          requested_attachment_name?: string | null;
          requested_attachment_mime_type?: string | null;
          requested_attachment_size?: number | null;
          requested_reply_to_message_id?: string | null;
          requested_story_reply_to_id?: string | null;
        };
        Returns: string;
      };
      list_visible_post_authors: {
        Args: { requested_post_ids: string[] };
        Returns: Array<{ user_id: string; display_name: string; chatter_tag: string | null; avatar_path: string | null }>;
      };
      open_view_once_message: {
        Args: { target_message_id: string };
        Returns: Array<{
          message_body: string;
          attachment_path: string | null;
          attachment_name: string | null;
          attachment_mime_type: string | null;
          attachment_size: number | null;
        }>;
      };
      list_group_members: {
        Args: { target_conversation_id: string };
        Returns: GroupMemberRow[];
      };
      update_group_title: {
        Args: { target_conversation_id: string; requested_title: string };
        Returns: string;
      };
      add_group_members: {
        Args: { target_conversation_id: string; requested_member_ids: string[] };
        Returns: number;
      };
      set_group_member_role: {
        Args: {
          target_conversation_id: string;
          target_user_id: string;
          requested_role: "admin" | "member";
        };
        Returns: string;
      };
      remove_group_member: {
        Args: { target_conversation_id: string; target_user_id: string };
        Returns: undefined;
      };
      leave_group: {
        Args: { target_conversation_id: string };
        Returns: string | null;
      };
      record_message_receipts: {
        Args: { requested_message_ids: string[]; mark_as_read?: boolean };
        Returns: undefined;
      };
      list_my_conversations: {
        Args: Record<string, never>;
        Returns: ConversationSummary[];
      };
      list_my_contacts: {
        Args: Record<string, never>;
        Returns: Array<{
          user_id: string;
          display_name: string;
          chatter_tag: string;
          avatar_path: string | null;
        }>;
      };
      list_my_contact_requests: {
        Args: Record<string, never>;
        Returns: Array<{
          request_id: string;
          from_user_id: string;
          from_display_name: string;
          from_chatter_tag: string | null;
          to_user_id: string;
          to_display_name: string;
          to_chatter_tag: string | null;
          status: "pending";
          created_at: string;
        }>;
      };
      create_conversation_event: {
        Args: {
          requested_conversation_id: string;
          requested_client_message_id: string;
          requested_title: string;
          requested_description: string;
          requested_location: string;
          requested_starts_at: string;
        };
        Returns: ConversationEventRow;
      };
      toggle_story_reaction: {
        Args: { target_story_id: string; requested_reaction: string };
        Returns: string | null;
      };
      list_visible_story_authors: {
        Args: { requested_user_ids: string[] };
        Returns: Array<{ user_id: string; display_name: string; chatter_tag: string | null; avatar_path: string | null }>;
      };
      list_visible_post_comment_authors: {
        Args: { target_post_id: string };
        Returns: Array<{ user_id: string; display_name: string; chatter_tag: string | null; avatar_path: string | null }>;
      };
      list_visible_post_comment_counts: {
        Args: { requested_post_ids: string[] };
        Returns: Array<{ post_id: string; comment_count: number }>;
      };
      start_direct_call: {
        Args: { target_conversation_id: string; requested_media_kind: CallMediaKind };
        Returns: CallSessionRow;
      };
      start_group_calls: {
        Args: { target_conversation_id: string; requested_callee_ids: string[]; requested_media_kind: CallMediaKind; requested_conference_id?: string | null };
        Returns: CallSessionRow[];
      };
      respond_to_call: {
        Args: { target_call_id: string; requested_action: "accept" | "decline" | "end" };
        Returns: CallSessionRow;
      };
      list_my_notifications: {
        Args: { notification_limit?: number };
        Returns: UserNotificationRow[];
      };
      mark_my_notifications_read: {
        Args: { notification_ids?: string[] | null };
        Returns: number;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
