"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Bell,
  Calendar,
  DollarSign,
  BookOpen,
  CheckCircle,
  Clock,
  AlertCircle,
} from "lucide-react";
import { getStudentNotifications } from "@/app/[locale]/(student)/student/actions";
import { formatDateTime } from "@/lib/timezone";

interface NotificationData {
  notifications: Array<{
    id: string;
    type: string;
    title: string;
    message: string;
    metadata?: any;
    isRead: boolean;
    readAt: Date | null;
    createdAt: Date;
  }>;
  timeZone: string;
}

export default function StudentNotificationsPage() {
  const [notificationsData, setNotificationsData] =
    useState<NotificationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | string>("all");

  useEffect(() => {
    fetchNotifications();
  }, []);

  const fetchNotifications = async () => {
    setLoading(true);
    try {
      const data = await getStudentNotifications();
      setNotificationsData(data);
    } catch (error) {
      console.error("Failed to fetch notifications:", error);
    } finally {
      setLoading(false);
    }
  };

  const markAsRead = async (notificationId: string) => {
    // This would be implemented with a server action
    console.log("Mark as read:", notificationId);
  };

  const markAllAsRead = async () => {
    // This would be implemented with a server action
    console.log("Mark all as read");
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Notifications</h1>
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="p-4">
                <div className="h-4 bg-muted rounded w-3/4 mb-2"></div>
                <div className="h-3 bg-muted rounded w-1/2"></div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (!notificationsData) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Student Notifications</CardTitle>
        </CardHeader>
        <CardContent>
          Your student profile is not linked yet. Please contact your school
          admin.
        </CardContent>
      </Card>
    );
  }

  const { notifications, timeZone } = notificationsData;

  const filteredNotifications = notifications.filter((notification) => {
    const readFilter =
      filter === "all" ||
      (filter === "read" && notification.isRead) ||
      (filter === "unread" && !notification.isRead);

    const typeFilterMatch =
      typeFilter === "all" || notification.type === typeFilter;

    return readFilter && typeFilterMatch;
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const notificationTypes = [...new Set(notifications.map((n) => n.type))];

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case "ANNOUNCEMENT":
        return <Bell className="h-4 w-4 text-blue-600" />;
      case "FEE":
        return <DollarSign className="h-4 w-4 text-green-600" />;
      case "CLASS":
        return <BookOpen className="h-4 w-4 text-purple-600" />;
      case "EXAM":
        return <Calendar className="h-4 w-4 text-orange-600" />;
      case "ALERT":
        return <AlertCircle className="h-4 w-4 text-red-600" />;
      default:
        return <Bell className="h-4 w-4 text-gray-600" />;
    }
  };

  const getNotificationColor = (type: string) => {
    switch (type) {
      case "ANNOUNCEMENT":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "FEE":
        return "bg-green-100 text-green-800 border-green-200";
      case "CLASS":
        return "bg-purple-100 text-purple-800 border-purple-200";
      case "EXAM":
        return "bg-orange-100 text-orange-800 border-orange-200";
      case "ALERT":
        return "bg-red-100 text-red-800 border-red-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Notifications</h1>
        <div className="flex items-center gap-2">
          <div className="text-sm text-muted-foreground">
            Timezone: {timeZone}
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Total Notifications
            </CardTitle>
            <Bell className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{notifications.length}</div>
            <p className="text-xs text-muted-foreground">All time</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Unread</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">
              {unreadCount}
            </div>
            <p className="text-xs text-muted-foreground">Pending read</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Read</CardTitle>
            <CheckCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {notifications.filter((n) => n.isRead).length}
            </div>
            <p className="text-xs text-muted-foreground">Already viewed</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Notifications</span>
            <div className="flex gap-2">
              <Select
                value={filter}
                onValueChange={(value: "all" | "unread" | "read") =>
                  setFilter(value)
                }
              >
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="unread">Unread</SelectItem>
                  <SelectItem value="read">Read</SelectItem>
                </SelectContent>
              </Select>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  {notificationTypes.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {unreadCount > 0 && (
                <Button variant="outline" size="sm" onClick={markAllAsRead}>
                  Mark All Read
                </Button>
              )}
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {filteredNotifications.length === 0 ? (
            <div className="text-center py-8">
              <Bell className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">
                No Notifications Found
              </h3>
              <p className="text-muted-foreground">
                {filter === "unread"
                  ? "You have no unread notifications."
                  : "No notifications match your current filters."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredNotifications.map((notification) => (
                <div
                  key={notification.id}
                  className={`p-4 rounded-lg border space-y-3 ${
                    !notification.isRead ? "bg-blue-50 border-blue-200" : ""
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-3">
                      {getNotificationIcon(notification.type)}
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <h3 className="font-semibold">
                            {notification.title}
                          </h3>
                          {!notification.isRead && (
                            <Badge variant="default" className="text-xs">
                              New
                            </Badge>
                          )}
                          <Badge
                            className={getNotificationColor(notification.type)}
                          >
                            {notification.type}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground mb-2">
                          {notification.message}
                        </p>
                        <div className="flex items-center gap-4 text-xs text-muted-foreground">
                          <span>
                            {formatDateTime(notification.createdAt, timeZone)}
                          </span>
                          {notification.isRead && notification.readAt && (
                            <span>
                              Read:{" "}
                              {formatDateTime(notification.readAt, timeZone)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {!notification.isRead && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => markAsRead(notification.id)}
                        >
                          Mark Read
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Notification Types Summary */}
      <Card>
        <CardHeader>
          <CardTitle>Notification Types</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {notificationTypes.map((type) => {
              const typeCount = notifications.filter(
                (n) => n.type === type,
              ).length;
              const unreadTypeCount = notifications.filter(
                (n) => n.type === type && !n.isRead,
              ).length;

              return (
                <div
                  key={type}
                  className="flex items-center justify-between p-3 rounded-lg border"
                >
                  <div className="flex items-center gap-2">
                    {getNotificationIcon(type)}
                    <span className="font-medium">{type}</span>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold">{typeCount}</div>
                    {unreadTypeCount > 0 && (
                      <div className="text-xs text-orange-600">
                        {unreadTypeCount} unread
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
