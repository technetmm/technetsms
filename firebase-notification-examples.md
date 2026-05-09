# Firebase Push Notification Payload Examples

This document shows the expected Firebase notification payload format for timetable auto-refresh functionality.

## Class Cancellation Notifications

### Class Cancelled
```json
{
  "notification": {
    "title": "Class Cancelled",
    "body": "Math class has been cancelled for today"
  },
  "data": {
    "payloadType": "timetable-class-cancelled",
    "url": "/teacher/timetable",
    "type": "timetable-class-cancelled"
  }
}
```

### Class Uncancelled
```json
{
  "notification": {
    "title": "Class Resumed", 
    "body": "Math class has been rescheduled"
  },
  "data": {
    "payloadType": "timetable-class-uncancelled",
    "url": "/teacher/timetable",
    "type": "timetable-class-uncancelled"
  }
}
```

## Replacement Class Notifications

### Replacement Class Created
```json
{
  "notification": {
    "title": "Replacement Class",
    "body": "A replacement class has been scheduled"
  },
  "data": {
    "payloadType": "timetable-replacement-class-created",
    "url": "/teacher/timetable",
    "type": "timetable-replacement-class-created"
  }
}
```

### Replacement Class Updated
```json
{
  "notification": {
    "title": "Replacement Updated",
    "body": "A replacement class has been updated"
  },
  "data": {
    "payloadType": "timetable-replacement-class-updated", 
    "url": "/teacher/timetable",
    "type": "timetable-replacement-class-updated"
  }
}
```

### Replacement Class Deleted
```json
{
  "notification": {
    "title": "Replacement Cancelled",
    "body": "A replacement class has been cancelled"
  },
  "data": {
    "payloadType": "timetable-replacement-class-deleted",
    "url": "/teacher/timetable", 
    "type": "timetable-replacement-class-deleted"
  }
}
```

## Timetable Slot Notifications

### Slot Created
```json
{
  "notification": {
    "title": "New Timetable Slot",
    "body": "A new timetable slot has been added"
  },
  "data": {
    "payloadType": "timetable-slot-created",
    "url": "/school/timetable",
    "type": "timetable-slot-created"
  }
}
```

### Slot Updated
```json
{
  "notification": {
    "title": "Timetable Updated",
    "body": "A timetable slot has been updated"
  },
  "data": {
    "payloadType": "timetable-slot-updated",
    "url": "/school/timetable",
    "type": "timetable-slot-updated"
  }
}
```

### Slot Deleted
```json
{
  "notification": {
    "title": "Timetable Slot Removed",
    "body": "A timetable slot has been removed"
  },
  "data": {
    "payloadType": "timetable-slot-deleted",
    "url": "/school/timetable",
    "type": "timetable-slot-deleted"
  }
}
```

## Important Notes

1. **payloadType field** is required and must match the expected values for auto-refresh to work
2. **URL targeting**: The `url` field should point to the relevant timetable page for the user role:
   - `/school/timetable` for School Admin
   - `/teacher/timetable` for Teachers  
   - `/student/timetable` for Students
3. **Auto-refresh behavior**: 
   - When user is on a matching timetable page → Auto-refresh
   - When user is on dashboard → Auto-refresh
   - When user is on other pages → Show toast with manual refresh button

## Testing

Use the Firebase console or your backend API to send these test payloads to verify auto-refresh functionality works correctly across all platforms.
