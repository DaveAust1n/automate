export type ScheduleStatus = "draft" | "queued" | "processing" | "published" | "failed" | "cancelled";

export interface ScheduledVideo {
  id: string;
  userId: string;
  youtubeChannelId: string;
  title: string;
  description?: string;
  scheduledAt: string;
  timezone: string;
  status: ScheduleStatus;
}
