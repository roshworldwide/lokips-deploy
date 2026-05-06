import React, { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface SchedulePostPickerProps {
  onSchedule: (datetime: Date) => void;
  onClose: () => void;
}

export function SchedulePostPicker({ onSchedule, onClose }: SchedulePostPickerProps) {
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedHour, setSelectedHour] = useState<string>('06');
  const [selectedMinute, setSelectedMinute] = useState<string>('00');
  const [selectedPeriod, setSelectedPeriod] = useState<'AM' | 'PM'>('PM');
  const [currentMonth, setCurrentMonth] = useState(new Date());

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const daysInMonth = new Date(
    currentMonth.getFullYear(),
    currentMonth.getMonth() + 1,
    0
  ).getDate();

  const firstDayOfMonth = new Date(
    currentMonth.getFullYear(),
    currentMonth.getMonth(),
    1
  ).getDay();

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const dayHeaders = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  const hours = Array.from({ length: 12 }, (_, i) => 
    String(i + 1).padStart(2, '0')
  );
  
  const minutes = Array.from({ length: 12 }, (_, i) => 
    String(i * 5).padStart(2, '0')
  );

  const goToPreviousMonth = () => {
    const newMonth = new Date(currentMonth);
    newMonth.setMonth(newMonth.getMonth() - 1);
    setCurrentMonth(newMonth);
  };

  const goToNextMonth = () => {
    const newMonth = new Date(currentMonth);
    newMonth.setMonth(newMonth.getMonth() + 1);
    setCurrentMonth(newMonth);
  };

  const isDateInPast = (date: Date) => {
    const checkDate = new Date(date);
    checkDate.setHours(0, 0, 0, 0);
    return checkDate < today;
  };

  const isToday = (date: Date) => {
    return date.toDateString() === new Date().toDateString();
  };

  const isSelected = (date: Date) => {
    return selectedDate?.toDateString() === date.toDateString();
  };

  const handleDateClick = (day: number) => {
    const date = new Date(
      currentMonth.getFullYear(),
      currentMonth.getMonth(),
      day
    );
    
    if (!isDateInPast(date)) {
      setSelectedDate(date);
    }
  };

  const handleConfirm = () => {
    if (!selectedDate) return;

    const scheduledDateTime = new Date(selectedDate);
    let hour = parseInt(selectedHour);
    if (selectedPeriod === 'PM' && hour !== 12) hour += 12;
    if (selectedPeriod === 'AM' && hour === 12) hour = 0;
    
    scheduledDateTime.setHours(hour, parseInt(selectedMinute), 0, 0);

    // Check if scheduled time is at least 5 minutes from now
    const now = new Date();
    const minScheduleTime = new Date(now.getTime() + 5 * 60000);
    
    if (scheduledDateTime < minScheduleTime) {
      alert('Please schedule at least 5 minutes from now');
      return;
    }

    onSchedule(scheduledDateTime);
    onClose();
  };

  const handleClear = () => {
    setSelectedDate(null);
    setSelectedHour('06');
    setSelectedMinute('00');
    setSelectedPeriod('PM');
  };

  const renderCalendarDays = () => {
    const days = [];
    
    // Empty cells for days before the first day of month
    for (let i = 0; i < firstDayOfMonth; i++) {
      days.push(<div key={`empty-${i}`} className="calendar-day" />);
    }
    
    // Days of the month
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(
        currentMonth.getFullYear(),
        currentMonth.getMonth(),
        day
      );
      
      const isPast = isDateInPast(date);
      const isTodayDate = isToday(date);
      const isSelectedDate = isSelected(date);
      
      days.push(
        <button
          key={day}
          onClick={() => handleDateClick(day)}
          disabled={isPast}
          className={`calendar-day ${isPast ? 'past' : ''} ${isTodayDate ? 'today' : ''} ${isSelectedDate ? 'selected' : ''}`}
        >
          {day}
        </button>
      );
    }
    
    return days;
  };

  const canConfirm = selectedDate !== null;
  const isPreviousMonthDisabled = 
    currentMonth.getMonth() === new Date().getMonth() &&
    currentMonth.getFullYear() === new Date().getFullYear();

  return (
    <div className="schedule-calendar">
      {/* Title */}
      <h3 className="text-lg font-semibold mb-4">Schedule Post</h3>

      {/* Calendar Header */}
      <div className="calendar-header">
        <button
          onClick={goToPreviousMonth}
          disabled={isPreviousMonthDisabled}
          className="nav-arrow"
          aria-label="Previous month"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        
        <span className="month-year">
          {monthNames[currentMonth.getMonth()]} {currentMonth.getFullYear()}
        </span>
        
        <button
          onClick={goToNextMonth}
          className="nav-arrow"
          aria-label="Next month"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Day Headers */}
      <div className="calendar-grid mb-2">
        {dayHeaders.map(day => (
          <div key={day} className="calendar-day-header">
            {day}
          </div>
        ))}
      </div>

      {/* Calendar Days */}
      <div className="calendar-grid mb-6">
        {renderCalendarDays()}
      </div>

      {/* Divider */}
      <div className="border-t border-border my-4" />

      {/* Time Picker */}
      <div className="mb-6">
        <label className="text-sm text-muted-foreground mb-2 block">Time</label>
        <div className="flex gap-2">
          <select
            value={selectedHour}
            onChange={(e) => setSelectedHour(e.target.value)}
            className="time-select flex-1"
          >
            {hours.map(hour => (
              <option key={hour} value={hour}>{hour}</option>
            ))}
          </select>
          
          <select
            value={selectedMinute}
            onChange={(e) => setSelectedMinute(e.target.value)}
            className="time-select flex-1"
          >
            {minutes.map(minute => (
              <option key={minute} value={minute}>{minute}</option>
            ))}
          </select>
          
          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value as 'AM' | 'PM')}
            className="time-select flex-1"
          >
            <option value="AM">AM</option>
            <option value="PM">PM</option>
          </select>
        </div>
      </div>

      {/* Confirm Button */}
      <Button
        onClick={handleConfirm}
        disabled={!canConfirm}
        className="w-full rounded-full mb-3"
      >
        Confirm Schedule
      </Button>

      {/* Clear Link */}
      <button
        onClick={handleClear}
        className="w-full text-center text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        Clear
      </button>
    </div>
  );
}
