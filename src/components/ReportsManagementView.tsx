'use client';

import React, { useState, useMemo } from 'react';
import { useApp } from '@/context/AppContext';
import { 
  TrendingUp, 
  Clock, 
  CheckCircle2, 
  AlertTriangle, 
  Calendar, 
  Download, 
  Truck, 
  Cake, 
  FileSpreadsheet, 
  Users, 
  ShieldCheck, 
  Filter,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  DollarSign,
  PieChart,
  BarChart3
} from 'lucide-react';
import { Order } from '@/types';

export const ReportsManagementView: React.FC = () => {
  const { orders, users, logs, currentUser } = useApp();

  // Date range state - Default to last 30 days
  const today = useMemo(() => new Date().toISOString().split('T')[0], []);
  const thirtyDaysAgo = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  }, []);

  const [startDate, setStartDate] = useState<string>(thirtyDaysAgo);
  const [endDate, setEndDate] = useState<string>(today);
  const [selectedReportTab, setSelectedReportTab] = useState<'overview' | 'delivery_accuracy' | 'kitchen_prep' | 'daily_summary' | 'agent_performance'>('overview');

  // Quick preset filter
  const handleQuickPreset = (days: number) => {
    const d = new Date();
    const end = d.toISOString().split('T')[0];
    d.setDate(d.getDate() - days);
    const start = d.toISOString().split('T')[0];
    setStartDate(start);
    setEndDate(end);
  };

  // Filter orders by date range
  const dateFilteredOrders = useMemo(() => {
    return orders.filter(order => {
      const orderDate = order.delivery_date || order.created_at.split('T')[0];
      return orderDate >= startDate && orderDate <= endDate;
    });
  }, [orders, startDate, endDate]);

  // Delivery boys map
  const deliveryStaff = useMemo(() => {
    return users.filter(u => u.role === 'delivery' || u.role === 'delivery_lead');
  }, [users]);

  // ==========================================
  // METRICS & ANALYSIS CALCULATIONS
  // ==========================================
  const completedDeliveries = useMemo(() => {
    return dateFilteredOrders.filter(o => o.order_type === 'home_delivery' && o.status === 'delivered');
  }, [dateFilteredOrders]);

  const allCompletedOrders = useMemo(() => {
    return dateFilteredOrders.filter(o => ['delivered', 'collected'].includes(o.status));
  }, [dateFilteredOrders]);

  // Helper to parse slot end time (e.g., "14:00 - 16:00" -> Date object on order date)
  const getSlotEndTime = (deliveryDate: string, timeSlot: string): Date | null => {
    try {
      const parts = timeSlot.split('-');
      if (parts.length >= 2) {
        const endPart = parts[1].trim(); // e.g. "16:00"
        const [hours, minutes] = endPart.split(':').map(Number);
        const d = new Date(deliveryDate);
        d.setHours(hours, minutes, 0, 0);
        return d;
      }
    } catch (e) {
      // fallback
    }
    return null;
  };

  // Helper to parse slot start time
  const getSlotStartTime = (deliveryDate: string, timeSlot: string): Date | null => {
    try {
      const parts = timeSlot.split('-');
      if (parts.length >= 1) {
        const startPart = parts[0].trim(); // e.g. "14:00"
        const [hours, minutes] = startPart.split(':').map(Number);
        const d = new Date(deliveryDate);
        d.setHours(hours, minutes, 0, 0);
        return d;
      }
    } catch (e) {
      // fallback
    }
    return null;
  };

  // Helper to calculate required kitchen ready deadline (must be ready at least 2 hours before the start of the delivery slot)
  const getKitchenTargetTime = (deliveryDate: string, timeSlot: string, targetDeliveryTimeStr?: string): Date => {
    const slotStart = getSlotStartTime(deliveryDate, timeSlot);
    if (slotStart) {
      // 2 hours before slot start time
      return new Date(slotStart.getTime() - 2 * 60 * 60 * 1000);
    }
    // Fallback if slot parsing fails: 2 hours before target_delivery_time
    const target = targetDeliveryTimeStr ? new Date(targetDeliveryTimeStr) : new Date(deliveryDate);
    return new Date(target.getTime() - 2 * 60 * 60 * 1000);
  };

  // REPORT 1: Expected Window vs Actual Delivered
  const deliveryAccuracyData = useMemo(() => {
    return completedDeliveries.map(order => {
      const slotEnd = getSlotEndTime(order.delivery_date, order.delivery_time_slot);
      const actualTime = order.delivered_at ? new Date(order.delivered_at) : (order.updated_at ? new Date(order.updated_at) : new Date());
      const targetTime = new Date(order.target_delivery_time);

      // On-time check: delivered before or within 10 mins grace of slot end
      const deadline = slotEnd || targetTime;
      const diffMinutes = Math.round((actualTime.getTime() - deadline.getTime()) / (1000 * 60));
      const isOnTime = diffMinutes <= 10; // Within 10 min grace period

      const driver = deliveryStaff.find(d => d.id === order.assigned_delivery_user_id);

      return {
        id: order.id,
        so: order.tally_so_number,
        customer: order.customer_name,
        area: order.delivery_area,
        date: order.delivery_date,
        slot: order.delivery_time_slot,
        deadlineStr: deadline.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }),
        actualTimeStr: actualTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }),
        diffMinutes,
        isOnTime,
        statusText: isOnTime ? (diffMinutes < -15 ? 'Early' : 'On-Time') : `Delayed by ${diffMinutes}m`,
        driverName: driver ? driver.full_name : (order.assignment_type === 'four_wheeler' ? '4-Wheeler Cab' : order.assignment_type === 'porter_uber' ? 'Porter/Uber' : 'Unassigned Rider'),
        assignmentType: order.assignment_type
      };
    });
  }, [completedDeliveries, deliveryStaff]);

  const onTimeDeliveryPercentage = useMemo(() => {
    if (deliveryAccuracyData.length === 0) return 100;
    const onTimeCount = deliveryAccuracyData.filter(d => d.isOnTime).length;
    return Math.round((onTimeCount / deliveryAccuracyData.length) * 100);
  }, [deliveryAccuracyData]);

  // REPORT 2: Expected Time vs Kitchen Prepared Time
  const kitchenPrepData = useMemo(() => {
    const ordersWithPrep = dateFilteredOrders.filter(o => o.status !== 'cancelled');
    return ordersWithPrep.map(order => {
      // Promptness rule: Cake must be ready at least 2 hours before the start of the delivery slot
      const kitchenTargetDeadline = getKitchenTargetTime(order.delivery_date, order.delivery_time_slot, order.target_delivery_time);
      const slotStartTime = getSlotStartTime(order.delivery_date, order.delivery_time_slot);

      const readyTime = order.ready_at 
        ? new Date(order.ready_at) 
        : (['ready_for_pickup', 'out_for_delivery', 'delivered', 'collected'].includes(order.status) ? new Date(order.updated_at) : null);
      
      const isPrepared = readyTime !== null;
      let diffMinutes = 0;
      let isReadyOnTime = true;

      if (readyTime) {
        // Difference relative to 2-hour buffer deadline: positive means ready after the 2hr deadline
        diffMinutes = Math.round((readyTime.getTime() - kitchenTargetDeadline.getTime()) / (1000 * 60));
        isReadyOnTime = diffMinutes <= 0; // Must be prepared by or before the 2hr prior deadline
      }

      return {
        id: order.id,
        so: order.tally_so_number,
        customer: order.customer_name,
        type: order.order_type === 'home_delivery' ? 'Home Delivery' : 'Outlet Pickup',
        itemsSummary: order.items.map(i => `${i.item_name} (${i.size_or_weight})`).join(', '),
        date: order.delivery_date,
        slot: order.delivery_time_slot,
        slotStartStr: slotStartTime ? slotStartTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : '',
        kitchenTargetStr: kitchenTargetDeadline.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }),
        readyStr: readyTime ? readyTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : 'Still In Kitchen',
        isPrepared,
        isReadyOnTime,
        diffMinutes,
        statusText: !isPrepared 
          ? 'Preparing...' 
          : isReadyOnTime 
          ? (diffMinutes < -60 ? 'Ready Well Ahead' : 'Prompt (≥2h prior)') 
          : `Delayed ${diffMinutes}m past 2h buffer`
      };
    });
  }, [dateFilteredOrders]);

  const onTimePrepPercentage = useMemo(() => {
    const prepared = kitchenPrepData.filter(p => p.isPrepared);
    if (prepared.length === 0) return 100;
    const onTimeCount = prepared.filter(p => p.isReadyOnTime).length;
    return Math.round((onTimeCount / prepared.length) * 100);
  }, [kitchenPrepData]);

  // REPORT 3: Daily Summary Report
  const dailySummaryMap = useMemo(() => {
    const map: Record<string, {
      date: string;
      totalOrders: number;
      homeDeliveries: number;
      outletPickups: number;
      totalDelivered: number;
      totalCollected: number;
      cancelled: number;
      revenueTotal: number;
      cashCollected: number;
      upiCollected: number;
      cardCollected: number;
      creditAmount: number;
    }> = {};

    dateFilteredOrders.forEach(o => {
      const dateKey = o.delivery_date || o.created_at.split('T')[0];
      if (!map[dateKey]) {
        map[dateKey] = {
          date: dateKey,
          totalOrders: 0,
          homeDeliveries: 0,
          outletPickups: 0,
          totalDelivered: 0,
          totalCollected: 0,
          cancelled: 0,
          revenueTotal: 0,
          cashCollected: 0,
          upiCollected: 0,
          cardCollected: 0,
          creditAmount: 0,
        };
      }

      const row = map[dateKey];
      row.totalOrders += 1;
      if (o.order_type === 'home_delivery') row.homeDeliveries += 1;
      if (o.order_type === 'outlet_pickup') row.outletPickups += 1;
      if (o.status === 'delivered') row.totalDelivered += 1;
      if (o.status === 'collected') row.totalCollected += 1;
      if (o.status === 'cancelled') row.cancelled += 1;

      if (o.status !== 'cancelled') {
        row.revenueTotal += (o.total_amount || 0);
        if (o.payment_status === 'credit') {
          row.creditAmount += (o.total_amount || 0);
        } else {
          if (o.delivery_payment_mode === 'cash') row.cashCollected += (o.delivery_payment_collected || 0);
          if (o.delivery_payment_mode === 'upi_qr') row.upiCollected += (o.delivery_payment_collected || 0);
          if (o.delivery_payment_mode === 'card') row.cardCollected += (o.delivery_payment_collected || 0);
          row.upiCollected += (o.advance_paid || 0); // Advance collected via desk/UPI
        }
      }
    });

    return Object.values(map).sort((a, b) => b.date.localeCompare(a.date));
  }, [dateFilteredOrders]);

  // Agent / Rider Trip Analysis
  const agentPerformanceData = useMemo(() => {
    return deliveryStaff.map(agent => {
      const assigned = dateFilteredOrders.filter(o => o.assigned_delivery_user_id === agent.id);
      const delivered = assigned.filter(o => o.status === 'delivered');
      const cash = delivered
        .filter(o => o.delivery_payment_mode === 'cash')
        .reduce((sum, o) => sum + (o.delivery_payment_collected || 0), 0);
      const upi = delivered
        .filter(o => o.delivery_payment_mode === 'upi_qr')
        .reduce((sum, o) => sum + (o.delivery_payment_collected || 0), 0);
      const totalAmount = cash + upi;

      // On-time rate per rider
      const riderAccurate = deliveryAccuracyData.filter(d => {
        const ord = orders.find(o => o.id === d.id);
        return ord?.assigned_delivery_user_id === agent.id;
      });
      const onTimeCount = riderAccurate.filter(r => r.isOnTime).length;
      const onTimeRate = riderAccurate.length > 0 ? Math.round((onTimeCount / riderAccurate.length) * 100) : 100;

      return {
        id: agent.id,
        name: agent.full_name,
        role: agent.role === 'delivery_lead' ? 'Lead & Rider' : 'Rider',
        phone: agent.phone_number,
        totalAssigned: assigned.length,
        totalDelivered: delivered.length,
        cashHandled: cash,
        upiHandled: upi,
        totalCollected: totalAmount,
        onTimeRate,
      };
    });
  }, [deliveryStaff, dateFilteredOrders, deliveryAccuracyData, orders]);

  // High-level CEO KPIs
  const totalRevenue = useMemo(() => {
    return dateFilteredOrders
      .filter(o => o.status !== 'cancelled')
      .reduce((sum, o) => sum + (o.total_amount || 0), 0);
  }, [dateFilteredOrders]);

  const totalDeliveredCount = completedDeliveries.length;
  const totalOrdersCount = dateFilteredOrders.length;

  // ==========================================
  // CSV EXPORT GENERATOR
  // ==========================================
  const downloadCSV = (filename: string, headers: string[], rows: (string | number)[][]) => {
    const csvContent = 'data:text/csv;charset=utf-8,' + [
      headers.join(','),
      ...rows.map(row => row.map(val => `"${String(val).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${filename}_${startDate}_to_${endDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportDeliveryAccuracyCSV = () => {
    const headers = [
      'Tally SO Number',
      'Customer Name',
      'Delivery Date',
      'Target Slot',
      'Expected Deadline',
      'Actual Delivered Time',
      'Delay (Minutes)',
      'Delivery Status',
      'Assigned Rider / Vehicle',
      'Delivery Area'
    ];
    const rows = deliveryAccuracyData.map(d => [
      d.so,
      d.customer,
      d.date,
      d.slot,
      d.deadlineStr,
      d.actualTimeStr,
      d.diffMinutes,
      d.statusText,
      d.driverName,
      d.area
    ]);
    downloadCSV('Ambrosia_Delivery_Time_Accuracy', headers, rows);
  };

  const exportKitchenPrepCSV = () => {
    const headers = [
      'Tally SO Number',
      'Customer Name',
      'Order Type',
      'Delivery Date',
      'Delivery Time Slot',
      'Required Ready Deadline (2h prior)',
      'Actual Kitchen Ready Time',
      'Promptly Prepared (>=2h buffer)?',
      'Variance (Minutes)',
      'Promptness Status',
      'Products'
    ];
    const rows = kitchenPrepData.map(p => [
      p.so,
      p.customer,
      p.type,
      p.date,
      p.slot,
      p.kitchenTargetStr,
      p.readyStr,
      p.isReadyOnTime ? 'YES' : 'NO',
      p.diffMinutes,
      p.statusText,
      p.itemsSummary
    ]);
    downloadCSV('Ambrosia_Kitchen_Prep_Accuracy', headers, rows);
  };

  const exportDailySummaryCSV = () => {
    const headers = [
      'Date',
      'Total Orders',
      'Home Deliveries',
      'Outlet Pickups',
      'Completed Deliveries',
      'Completed Pickups',
      'Cancelled Orders',
      'Total Sales Volume (INR)',
      'Cash Handed Over',
      'UPI / Online Collected',
      'POS Card Collected',
      'Credit Account Amount'
    ];
    const rows = dailySummaryMap.map(d => [
      d.date,
      d.totalOrders,
      d.homeDeliveries,
      d.outletPickups,
      d.totalDelivered,
      d.totalCollected,
      d.cancelled,
      d.revenueTotal,
      d.cashCollected,
      d.upiCollected,
      d.cardCollected,
      d.creditAmount
    ]);
    downloadCSV('Ambrosia_Daily_Deliveries_Summary', headers, rows);
  };

  const exportAgentPerformanceCSV = () => {
    const headers = [
      'Agent Name',
      'Role',
      'Contact Number',
      'Total Assigned Deliveries',
      'Delivered Deliveries',
      'On-Time Delivery Rate (%)',
      'Cash Collected (INR)',
      'UPI Collected (INR)',
      'Total Handover Value (INR)'
    ];
    const rows = agentPerformanceData.map(a => [
      a.name,
      a.role,
      a.phone,
      a.totalAssigned,
      a.totalDelivered,
      `${a.onTimeRate}%`,
      a.cashHandled,
      a.upiHandled,
      a.totalCollected
    ]);
    downloadCSV('Ambrosia_Rider_Agent_Performance', headers, rows);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      
      {/* Top Header & Date Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-black/[0.06]">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-[#1D1D1F]">
              Management Analytics & Reports
            </h1>
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider bg-black text-white px-2.5 py-0.5 rounded-full">
              Executive View
            </span>
          </div>
          <p className="text-xs text-[#86868B] mt-1">
            Real-time delivery performance, kitchen lead-time accuracy, and operational revenue summaries.
          </p>
        </div>

        {/* Custom Date Range Picker & Quick Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-[#F5F5F7] p-1 rounded-xl border border-black/[0.06] text-xs">
            <button
              onClick={() => handleQuickPreset(0)}
              className={`px-2.5 py-1 rounded-lg font-medium transition-all ${
                startDate === today && endDate === today 
                  ? 'bg-white text-black shadow-xs font-semibold' 
                  : 'text-[#6E6E73] hover:text-black'
              }`}
            >
              Today
            </button>
            <button
              onClick={() => handleQuickPreset(7)}
              className={`px-2.5 py-1 rounded-lg font-medium transition-all ${
                startDate !== today && startDate === new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0]
                  ? 'bg-white text-black shadow-xs font-semibold' 
                  : 'text-[#6E6E73] hover:text-black'
              }`}
            >
              7 Days
            </button>
            <button
              onClick={() => handleQuickPreset(30)}
              className={`px-2.5 py-1 rounded-lg font-medium transition-all ${
                startDate === thirtyDaysAgo 
                  ? 'bg-white text-black shadow-xs font-semibold' 
                  : 'text-[#6E6E73] hover:text-black'
              }`}
            >
              30 Days
            </button>
          </div>

          <div className="flex items-center gap-1.5 bg-white border border-black/[0.08] px-3 py-1.5 rounded-xl shadow-2xs text-xs">
            <Calendar className="w-3.5 h-3.5 text-[#86868B]" />
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="outline-none text-xs font-semibold text-[#1D1D1F] bg-transparent"
            />
            <span className="text-[#86868B] font-medium">to</span>
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="outline-none text-xs font-semibold text-[#1D1D1F] bg-transparent"
            />
          </div>
        </div>
      </div>

      {/* CEO Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        
        {/* Metric 1: On-Time Delivery Rate */}
        <div className="apple-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#86868B] uppercase tracking-wider">
              On-Time Deliveries
            </span>
            <div className={`p-1.5 rounded-lg ${onTimeDeliveryPercentage >= 90 ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'}`}>
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold tracking-tight text-[#1D1D1F]">
              {onTimeDeliveryPercentage}%
            </div>
            <p className="text-[11px] text-[#86868B] mt-0.5">
              {deliveryAccuracyData.filter(d => d.isOnTime).length} of {deliveryAccuracyData.length} within window
            </p>
          </div>
        </div>

        {/* Metric 2: Kitchen On-Time Prep Rate */}
        <div className="apple-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#86868B] uppercase tracking-wider">
              Kitchen Prepared On-Time
            </span>
            <div className={`p-1.5 rounded-lg ${onTimePrepPercentage >= 90 ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'}`}>
              <Cake className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold tracking-tight text-[#1D1D1F]">
              {onTimePrepPercentage}%
            </div>
            <p className="text-[11px] text-[#86868B] mt-0.5">
              Ready before rider dispatch slot
            </p>
          </div>
        </div>

        {/* Metric 3: Total Completed Deliveries */}
        <div className="apple-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#86868B] uppercase tracking-wider">
              Delivered Trips
            </span>
            <div className="p-1.5 rounded-lg bg-[#0071E3]/10 text-[#0071E3]">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold tracking-tight text-[#1D1D1F]">
              {totalDeliveredCount}
            </div>
            <p className="text-[11px] text-[#86868B] mt-0.5">
              Out of {dateFilteredOrders.filter(o => o.order_type === 'home_delivery').length} home orders
            </p>
          </div>
        </div>

        {/* Metric 4: Gross Sales Volume in Range */}
        <div className="apple-card p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#86868B] uppercase tracking-wider">
              Total Order Volume
            </span>
            <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-bold tracking-tight text-[#1D1D1F]">
              ₹{totalRevenue.toLocaleString('en-IN')}
            </div>
            <p className="text-[11px] text-[#86868B] mt-0.5">
              Across {totalOrdersCount} total orders in period
            </p>
          </div>
        </div>

      </div>

      {/* Navigation Sub-Tabs & Export Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/[0.06] pb-3">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-1">
          <button
            onClick={() => setSelectedReportTab('overview')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap ${
              selectedReportTab === 'overview'
                ? 'bg-black text-white shadow-xs'
                : 'text-[#6E6E73] hover:text-black hover:bg-[#F5F5F7]'
            }`}
          >
            📊 Executive Overview & Charts
          </button>
          <button
            onClick={() => setSelectedReportTab('delivery_accuracy')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap ${
              selectedReportTab === 'delivery_accuracy'
                ? 'bg-black text-white shadow-xs'
                : 'text-[#6E6E73] hover:text-black hover:bg-[#F5F5F7]'
            }`}
          >
            🚚 1. Delivery Window vs Actual ({deliveryAccuracyData.length})
          </button>
          <button
            onClick={() => setSelectedReportTab('kitchen_prep')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap ${
              selectedReportTab === 'kitchen_prep'
                ? 'bg-black text-white shadow-xs'
                : 'text-[#6E6E73] hover:text-black hover:bg-[#F5F5F7]'
            }`}
          >
            🎂 2. Kitchen Prep Accuracy ({kitchenPrepData.length})
          </button>
          <button
            onClick={() => setSelectedReportTab('daily_summary')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap ${
              selectedReportTab === 'daily_summary'
                ? 'bg-black text-white shadow-xs'
                : 'text-[#6E6E73] hover:text-black hover:bg-[#F5F5F7]'
            }`}
          >
            📅 3. Daily Summary ({dailySummaryMap.length} Days)
          </button>
          <button
            onClick={() => setSelectedReportTab('agent_performance')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap ${
              selectedReportTab === 'agent_performance'
                ? 'bg-black text-white shadow-xs'
                : 'text-[#6E6E73] hover:text-black hover:bg-[#F5F5F7]'
            }`}
          >
            🛵 Rider Performance
          </button>
        </div>

        {/* Dynamic Download CSV Button */}
        <div>
          {selectedReportTab === 'delivery_accuracy' && (
            <button
              onClick={exportDeliveryAccuracyCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Delivery Accuracy CSV</span>
            </button>
          )}
          {selectedReportTab === 'kitchen_prep' && (
            <button
              onClick={exportKitchenPrepCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Kitchen Prep CSV</span>
            </button>
          )}
          {selectedReportTab === 'daily_summary' && (
            <button
              onClick={exportDailySummaryCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Daily Summary CSV</span>
            </button>
          )}
          {selectedReportTab === 'agent_performance' && (
            <button
              onClick={exportAgentPerformanceCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Rider Performance CSV</span>
            </button>
          )}
          {selectedReportTab === 'overview' && (
            <div className="flex items-center gap-2">
              <button
                onClick={exportDailySummaryCSV}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-black hover:bg-black/90 text-white rounded-xl text-xs font-semibold shadow-xs transition-all"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Executive Report</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* TAB 0: EXECUTIVE CHARTS & DASHBOARD VISUALIZATIONS */}
      {/* ========================================================================= */}
      {selectedReportTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            
            {/* Visual Chart 1: Delivery On-Time Distribution */}
            <div className="apple-card p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-black/[0.05] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#1D1D1F]">
                    Delivery Time Precision
                  </h3>
                  <p className="text-[11px] text-[#86868B]">
                    Performance against target delivery slot commitments
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md">
                  {onTimeDeliveryPercentage}% Target Hit
                </span>
              </div>

              {/* Progress Bar Chart */}
              <div className="space-y-3 pt-1">
                <div>
                  <div className="flex justify-between text-xs font-semibold text-[#1D1D1F] mb-1">
                    <span>Delivered On-Time or Early</span>
                    <span>{deliveryAccuracyData.filter(d => d.isOnTime).length} orders ({onTimeDeliveryPercentage}%)</span>
                  </div>
                  <div className="w-full h-3 bg-[#E8E8ED] rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-emerald-500 rounded-full transition-all duration-500" 
                      style={{ width: `${onTimeDeliveryPercentage}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold text-[#1D1D1F] mb-1">
                    <span>Delayed Deliveries</span>
                    <span>{deliveryAccuracyData.filter(d => !d.isOnTime).length} orders ({100 - onTimeDeliveryPercentage}%)</span>
                  </div>
                  <div className="w-full h-3 bg-[#E8E8ED] rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-rose-500 rounded-full transition-all duration-500" 
                      style={{ width: `${100 - onTimeDeliveryPercentage}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 bg-[#F5F5F7] rounded-xl text-xs text-[#6E6E73] flex items-center justify-between">
                <span>Total Delivery Trips Logged:</span>
                <span className="font-mono font-bold text-[#1D1D1F]">{deliveryAccuracyData.length}</span>
              </div>
            </div>

            {/* Visual Chart 2: Kitchen Cake Preparation Accuracy */}
            <div className="apple-card p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-black/[0.05] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#1D1D1F]">
                    Kitchen Preparation Punctuality
                  </h3>
                  <p className="text-[11px] text-[#86868B]">
                    Promptness standard: Cake ready at least 2 hours before delivery slot start
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md">
                  {onTimePrepPercentage}% Prompt (≥2h buffer)
                </span>
              </div>

              {/* Progress Bar Chart */}
              <div className="space-y-3 pt-1">
                <div>
                  <div className="flex justify-between text-xs font-semibold text-[#1D1D1F] mb-1">
                    <span>Prompt (Ready ≥2h before slot)</span>
                    <span>{kitchenPrepData.filter(p => p.isReadyOnTime).length} orders ({onTimePrepPercentage}%)</span>
                  </div>
                  <div className="w-full h-3 bg-[#E8E8ED] rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-[#0071E3] rounded-full transition-all duration-500" 
                      style={{ width: `${onTimePrepPercentage}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-semibold text-[#1D1D1F] mb-1">
                    <span>Delayed past 2h threshold</span>
                    <span>{kitchenPrepData.filter(p => !p.isReadyOnTime).length} orders ({100 - onTimePrepPercentage}%)</span>
                  </div>
                  <div className="w-full h-3 bg-[#E8E8ED] rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-amber-500 rounded-full transition-all duration-500" 
                      style={{ width: `${100 - onTimePrepPercentage}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 bg-[#F5F5F7] rounded-xl text-xs text-[#6E6E73] flex items-center justify-between">
                <span>Total Cake Orders Analyzed:</span>
                <span className="font-mono font-bold text-[#1D1D1F]">{kitchenPrepData.length}</span>
              </div>
            </div>

          </div>

          {/* Quick Summary Snapshot Table */}
          <div className="apple-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-black/[0.05] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#1D1D1F]">
                  Recent Daily Performance Snapshot
                </h3>
                <p className="text-[11px] text-[#86868B]">
                  Aggregated revenue and completed orders for the selected date window
                </p>
              </div>
              <button
                onClick={() => setSelectedReportTab('daily_summary')}
                className="text-xs text-[#0071E3] hover:underline flex items-center font-semibold"
              >
                <span>View Full Daily Report</span>
                <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-black/[0.05] text-[#86868B] text-[10px] uppercase font-semibold">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Total Orders</th>
                    <th className="py-2.5 px-3">Home Deliveries</th>
                    <th className="py-2.5 px-3">Outlet Pickups</th>
                    <th className="py-2.5 px-3">Completed Deliveries</th>
                    <th className="py-2.5 px-3 text-right">Revenue (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.04]">
                  {dailySummaryMap.slice(0, 5).map(row => (
                    <tr key={row.date} className="hover:bg-black/[0.02]">
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#1D1D1F]">{row.date}</td>
                      <td className="py-2.5 px-3 font-semibold">{row.totalOrders}</td>
                      <td className="py-2.5 px-3 text-[#424245]">{row.homeDeliveries}</td>
                      <td className="py-2.5 px-3 text-[#424245]">{row.outletPickups}</td>
                      <td className="py-2.5 px-3">
                        <span className="inline-block px-2 py-0.5 bg-emerald-50 text-emerald-700 font-semibold rounded text-[11px]">
                          {row.totalDelivered} Delivered
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-[#1D1D1F]">
                        ₹{row.revenueTotal.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: REPORT 1 - EXPECTED DELIVERY WINDOW VS ACTUAL DELIVERED */}
      {/* ========================================================================= */}
      {selectedReportTab === 'delivery_accuracy' && (
        <div className="apple-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/[0.05] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#1D1D1F] flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#0071E3]" />
                Expected Delivery Window vs. Actual Delivery Time
              </h3>
              <p className="text-[11px] text-[#86868B] mt-0.5">
                Evaluates every completed home delivery against its booked time slot to highlight driver delays.
              </p>
            </div>
            <span className="text-xs bg-emerald-50 text-emerald-700 font-bold px-3 py-1 rounded-full border border-emerald-200">
              {onTimeDeliveryPercentage}% Overall On-Time
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F5F7] text-[#86868B] text-[10px] uppercase font-semibold border-b border-black/[0.06]">
                <tr>
                  <th className="py-3 px-3">Tally SO #</th>
                  <th className="py-3 px-3">Customer & Area</th>
                  <th className="py-3 px-3">Delivery Date</th>
                  <th className="py-3 px-3">Target Slot</th>
                  <th className="py-3 px-3">Slot Deadline</th>
                  <th className="py-3 px-3">Actual Delivered</th>
                  <th className="py-3 px-3">Punctuality Status</th>
                  <th className="py-3 px-3">Rider / Vehicle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04]">
                {deliveryAccuracyData.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-[#86868B] text-xs">
                      No delivered orders recorded within the selected date range.
                    </td>
                  </tr>
                ) : (
                  deliveryAccuracyData.map(d => (
                    <tr key={d.id} className="hover:bg-black/[0.02]">
                      <td className="py-3 px-3 font-mono font-bold text-[#1D1D1F]">
                        {d.so}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#1D1D1F]">{d.customer}</div>
                        <div className="text-[10px] text-[#86868B]">{d.area}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[#424245]">
                        {d.date}
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#0071E3]">
                        {d.slot}
                      </td>
                      <td className="py-3 px-3 font-mono text-[#86868B]">
                        {d.deadlineStr}
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-[#1D1D1F]">
                        {d.actualTimeStr}
                      </td>
                      <td className="py-3 px-3">
                        <span className={`inline-block px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                          d.isOnTime 
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}>
                          {d.statusText}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-medium text-[#424245]">
                        {d.driverName}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: REPORT 2 - EXPECTED DELIVERY TIME VS KITCHEN READY TIME */}
      {/* ========================================================================= */}
      {selectedReportTab === 'kitchen_prep' && (
        <div className="apple-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/[0.05] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#1D1D1F] flex items-center gap-2">
                <Cake className="w-4 h-4 text-amber-600" />
                Target Delivery Slot vs. Kitchen Ready Time
              </h3>
              <p className="text-[11px] text-[#86868B] mt-0.5">
                Standard: Cake must be prepared and ready in the chiller at least 2 hours before the start of the delivery slot.
              </p>
            </div>
            <span className="text-xs bg-emerald-50 text-emerald-700 font-bold px-3 py-1 rounded-full border border-emerald-200">
              {onTimePrepPercentage}% Met 2-Hour Buffer Standard
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F5F7] text-[#86868B] text-[10px] uppercase font-semibold border-b border-black/[0.06]">
                <tr>
                  <th className="py-3 px-3">Tally SO #</th>
                  <th className="py-3 px-3">Customer & Products</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Delivery Date & Slot</th>
                  <th className="py-3 px-3">Required Ready Deadline (2h prior)</th>
                  <th className="py-3 px-3">Actual Ready Time</th>
                  <th className="py-3 px-3">Kitchen Promptness Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04]">
                {kitchenPrepData.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[#86868B] text-xs">
                      No orders found within the selected date range.
                    </td>
                  </tr>
                ) : (
                  kitchenPrepData.map(p => (
                    <tr key={p.id} className="hover:bg-black/[0.02]">
                      <td className="py-3 px-3 font-mono font-bold text-[#1D1D1F]">
                        {p.so}
                      </td>
                      <td className="py-3 px-3 max-w-xs">
                        <div className="font-semibold text-[#1D1D1F]">{p.customer}</div>
                        <div className="text-[11px] text-[#86868B] truncate">{p.itemsSummary}</div>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                          p.type === 'Home Delivery' ? 'bg-[#0071E3]/10 text-[#0071E3]' : 'bg-purple-50 text-purple-700'
                        }`}>
                          {p.type}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-mono text-[#424245]">{p.date}</div>
                        <div className="text-[10px] font-semibold text-[#6E6E73]">{p.slot}</div>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-[#1D1D1F]">
                        {p.kitchenTargetStr}
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-[#424245]">
                        {p.readyStr}
                      </td>
                      <td className="py-3 px-3">
                        <span className={`inline-block px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                          !p.isPrepared
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : p.isReadyOnTime
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}>
                          {p.statusText}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: REPORT 3 - TOTAL SUMMARY OF DELIVERIES COMPLETED IN A DAY */}
      {/* ========================================================================= */}
      {selectedReportTab === 'daily_summary' && (
        <div className="apple-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/[0.05] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#1D1D1F] flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                Total Daily Deliveries & Financial Closeout Summary
              </h3>
              <p className="text-[11px] text-[#86868B] mt-0.5">
                Complete daily audit of orders booked, delivered, collected, and total payment reconciliation.
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-[#1D1D1F] bg-[#F5F5F7] px-3 py-1 rounded-xl border border-black/[0.05]">
              {dailySummaryMap.length} Total Days Analyzed
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F5F7] text-[#86868B] text-[10px] uppercase font-semibold border-b border-black/[0.06]">
                <tr>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Total Orders</th>
                  <th className="py-3 px-3">Home Deliveries</th>
                  <th className="py-3 px-3">Delivered</th>
                  <th className="py-3 px-3">Outlet Pickups</th>
                  <th className="py-3 px-3">Collected</th>
                  <th className="py-3 px-3">Cancelled</th>
                  <th className="py-3 px-3 text-right">Cash In Hand</th>
                  <th className="py-3 px-3 text-right">UPI / Digital</th>
                  <th className="py-3 px-3 text-right">Total Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04]">
                {dailySummaryMap.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-[#86868B] text-xs">
                      No operational data recorded for this date range.
                    </td>
                  </tr>
                ) : (
                  dailySummaryMap.map(d => (
                    <tr key={d.date} className="hover:bg-black/[0.02]">
                      <td className="py-3 px-3 font-mono font-bold text-[#1D1D1F]">
                        {d.date}
                      </td>
                      <td className="py-3 px-3 font-bold text-[#1D1D1F]">
                        {d.totalOrders}
                      </td>
                      <td className="py-3 px-3 text-[#424245]">
                        {d.homeDeliveries}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-emerald-700">
                          {d.totalDelivered}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-[#424245]">
                        {d.outletPickups}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-purple-700">
                          {d.totalCollected}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-rose-600">
                        {d.cancelled}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-[#1D1D1F]">
                        ₹{d.cashCollected.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-[#1D1D1F]">
                        ₹{d.upiCollected.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700">
                        ₹{d.revenueTotal.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: RIDER / AGENT PERFORMANCE REPORT */}
      {/* ========================================================================= */}
      {selectedReportTab === 'agent_performance' && (
        <div className="apple-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/[0.05] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#1D1D1F] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0071E3]" />
                Delivery Agent & Rider Performance
              </h3>
              <p className="text-[11px] text-[#86868B] mt-0.5">
                Number of completed deliveries, punctuality hit rate, and physical cash/UPI collections per rider.
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-[#1D1D1F] bg-[#F5F5F7] px-3 py-1 rounded-xl border border-black/[0.05]">
              {agentPerformanceData.length} Active Fleet Members
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F5F7] text-[#86868B] text-[10px] uppercase font-semibold border-b border-black/[0.06]">
                <tr>
                  <th className="py-3 px-3">Rider Name</th>
                  <th className="py-3 px-3">Role</th>
                  <th className="py-3 px-3">Contact</th>
                  <th className="py-3 px-3">Assigned Deliveries</th>
                  <th className="py-3 px-3">Completed Trips</th>
                  <th className="py-3 px-3">On-Time Precision</th>
                  <th className="py-3 px-3 text-right">Cash Handled</th>
                  <th className="py-3 px-3 text-right">UPI Collected</th>
                  <th className="py-3 px-3 text-right">Total Settlement Handover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.04]">
                {agentPerformanceData.map(agent => (
                  <tr key={agent.id} className="hover:bg-black/[0.02]">
                    <td className="py-3 px-3 font-semibold text-[#1D1D1F]">
                      {agent.name}
                    </td>
                    <td className="py-3 px-3">
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-black/[0.04] text-[#424245]">
                        {agent.role}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-[#86868B]">
                      {agent.phone}
                    </td>
                    <td className="py-3 px-3 font-semibold">
                      {agent.totalAssigned}
                    </td>
                    <td className="py-3 px-3 font-bold text-emerald-700">
                      {agent.totalDelivered}
                    </td>
                    <td className="py-3 px-3">
                      <span className={`inline-block px-2 py-0.5 rounded-md font-mono font-bold text-[10px] ${
                        agent.onTimeRate >= 90 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                      }`}>
                        {agent.onTimeRate}%
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-[#1D1D1F]">
                      ₹{agent.cashHandled.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-[#1D1D1F]">
                      ₹{agent.upiHandled.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-[#1D1D1F]">
                      ₹{agent.totalCollected.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </div>
  );
};
