export type BookingNotification = {
  id: string;
  service: string;
  startsAt: string;
  createdAt: string;
  read: boolean;
};

export type BookingNotificationFeed = {
  unread: number;
  items?: BookingNotification[];
};
