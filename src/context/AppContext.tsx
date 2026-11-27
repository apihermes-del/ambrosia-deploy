'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { 
  Order, 
  UserProfile, 
  Kitchen, 
  PickupLocation, 
  OrderStatus, 
  ItemStatus, 
  OrderLog, 
  AdminSettingsConfig,
  AssignmentType,
  PaymentMode
} from '@/types';
import { initialOrders, mockUsers, mockKitchens, mockPickupLocations, initialLogs } from '@/lib/mockData';
import { defaultSettingsConfig } from '@/lib/deliveryPricing';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';

interface AppContextType {
  orders: Order[];
  logs: OrderLog[];
  currentUser: UserProfile | null;
  authInitialized: boolean;
  users: UserProfile[];
  addUser: (name: string, phone: string, role: UserProfile['role'], department?: string, pin?: string) => void;
  updateUserPin: (userId: string, newPin: string, clearMustReset?: boolean) => void;
  removeUser: (userId: string) => void;
  kitchens: Kitchen[];
  pickupLocations: PickupLocation[];
  setKitchens: (kitchens: Kitchen[]) => void;
  setPickupLocations: (locations: PickupLocation[]) => void;
  addPickupLocation: (name: string, category: PickupLocation['category']) => void;
  removePickupLocation: (id: string) => void;
  addKitchen: (name: string, description?: string) => void;
  removeKitchen: (id: string) => void;
  onDutyDrivers: string[]; // for backwards compatibility / today
  getOnDutyDriversForDate: (date: string) => string[];
  settingsConfig: AdminSettingsConfig;
  updateSettingsConfig: (config: AdminSettingsConfig) => void;
  setCurrentUserRole: (role: UserProfile['role']) => void;
  setCurrentUser: (user: UserProfile | null) => void;
  logout: () => void;
  loginWithPin: (phone: string, pin: string) => { success: boolean; message?: string };
  addLog: (orderId: string, action: string, details?: string) => void;
  createOrder: (order: Omit<Order, 'id' | 'created_at' | 'updated_at' | 'pending_amount'>) => void;
  updateOrder: (orderId: string, updatedFields: Partial<Order>, editSummary?: string) => void;
  cancelOrder: (orderId: string, reason: string) => void;
  updateOrderStatus: (orderId: string, status: OrderStatus, additionalData?: Partial<Order>, actionNote?: string) => void;
  updateItemStatus: (orderId: string, itemId: string, status: ItemStatus, kitchenId?: string, photoUrl?: string) => void;
  assignVehicleOrDriver: (orderId: string, assignmentType: AssignmentType, driverUserId?: string, thirdPartyRef?: string) => void;
  toggleDriverDuty: (driverUserId: string, date?: string) => void;
  markDelivered: (orderId: string, paymentCollected: number, paymentMode: PaymentMode) => void;
  markCollected: (orderId: string, collectionTime?: string) => void;
  rescheduleOrderDate: (orderId: string, newDate: string, newSlot?: string) => void;
  updateTallySINumber: (orderId: string, tallySINumber: string) => void;
  closeDriverDay: (driverUserId: string) => void;
  closeAdminDayReconciliation: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [orders, setOrders] = useState<Order[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('ambrosia_orders_v3');
      if (saved) {
        try { return JSON.parse(saved); } catch (e) { console.error(e); }
      }
    }
    return initialOrders;
  });

  const [logs, setLogs] = useState<OrderLog[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('ambrosia_logs_v3');
      if (saved) {
        try { return JSON.parse(saved); } catch (e) { console.error(e); }
      }
    }
    return initialLogs;
  });

  const [settingsConfig, setSettingsConfig] = useState<AdminSettingsConfig>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('ambrosia_admin_settings');
      if (saved) {
        try { return JSON.parse(saved); } catch (e) { console.error(e); }
      }
    }
    return defaultSettingsConfig;
  });

  const [users, setUsers] = useState<UserProfile[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('ambrosia_team_users');
      if (saved) {
        try { return JSON.parse(saved); } catch (e) { console.error(e); }
      }
    }
    return mockUsers;
  });

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authInitialized, setAuthInitialized] = useState<boolean>(false);

  // Flags to avoid pushing stale initial state back to Supabase during hydration
  const isInitialSyncDone = React.useRef<boolean>(false);
  const isRemoteUpdateInProgress = React.useRef<boolean>(false);
  const remoteTimerRef = React.useRef<NodeJS.Timeout | null>(null);

  // Restore session from localStorage once mounted
  useEffect(() => {
    const saved = localStorage.getItem('ambrosia_current_user');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.id) {
          setCurrentUser(parsed);
        }
      } catch (e) {
        console.error(e);
      }
    }
    setAuthInitialized(true);
  }, []);

  useEffect(() => {
    localStorage.setItem('ambrosia_team_users', JSON.stringify(users));
    // Only push to Supabase if initial sync has occurred and this is a user-initiated change
    if (isInitialSyncDone.current && !isRemoteUpdateInProgress.current && isSupabaseConfigured && supabase) {
      supabase.from('system_settings').upsert({
        key: 'ambrosia_team_users',
        value: users,
        updated_at: new Date().toISOString()
      }).then();
    }
  }, [users]);

  useEffect(() => {
    if (currentUser) {
      localStorage.setItem('ambrosia_current_user', JSON.stringify(currentUser));
    } else {
      localStorage.removeItem('ambrosia_current_user');
    }
  }, [currentUser]);

  const addUser = (name: string, phone: string, role: UserProfile['role'], department?: string, pin?: string) => {
    const formattedPhone = phone.trim().startsWith('+') ? phone.trim() : `+91 ${phone.trim()}`;
    const defaultPin = pin?.trim() || (role === 'super_admin' ? 'ambrosia2026' : '1234');
    const newUser: UserProfile = {
      id: `usr-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      full_name: name.trim(),
      phone_number: formattedPhone,
      role,
      department: department?.trim() || role.replace('_', ' '),
      pin: defaultPin,
      must_reset_pin: role !== 'super_admin', // Force staff to customize their PIN on first login
      is_active: true,
    };
    setUsers(prev => [...prev, newUser]);
    addLog('SYSTEM', 'Employee Added to System', `${newUser.full_name} (${role.replace('_', ' ')} - ${newUser.phone_number})`);
  };

  const updateUserPin = (userId: string, newPin: string, clearMustReset: boolean = true) => {
    setUsers(prev => prev.map(u => {
      if (u.id === userId) {
        return { 
          ...u, 
          pin: newPin.trim(), 
          must_reset_pin: clearMustReset ? false : u.must_reset_pin 
        };
      }
      return u;
    }));

    if (currentUser?.id === userId) {
      setCurrentUser(prev => prev ? { ...prev, pin: newPin.trim(), must_reset_pin: clearMustReset ? false : prev.must_reset_pin } : null);
    }

    const target = users.find(u => u.id === userId);
    addLog('SYSTEM', 'Employee PIN / Password Reset', `Updated security credentials for ${target?.full_name}`);
  };

  const removeUser = (userId: string) => {
    const toRemove = users.find(u => u.id === userId);
    if (!toRemove) return;
    setUsers(prev => prev.filter(u => u.id !== userId));
    addLog('SYSTEM', 'Employee Removed from System', `${toRemove.full_name} (${toRemove.phone_number})`);
  };

  const loginWithPin = (phone: string, pin: string): { success: boolean; message?: string } => {
    // Normalise phone comparison (strip spaces, dashes, +91)
    const cleanInput = phone.replace(/[^0-9]/g, '').slice(-10);
    const found = users.find(u => u.phone_number.replace(/[^0-9]/g, '').slice(-10) === cleanInput);

    if (!found) {
      return { 
        success: false, 
        message: 'Phone number not registered. Please contact the Ambrosia Admin to be registered in the team roster.' 
      };
    }

    if (!found.is_active) {
      return {
        success: false,
        message: 'This account has been deactivated. Please contact your manager.'
      };
    }

    // Check credentials:
    // 1. Current active PIN / Password (e.g. customized third password or latest set PIN)
    // 2. Fixed Master Emergency Fallback:
    //    - For super_admin: always accepts "ambrosia2026" as an emergency fallback
    //    - For regular staff: if never set or admin resets it, "1234" is the initial fallback
    const trimmedInputPin = pin.trim();
    const activePin = found.pin || (found.role === 'super_admin' ? 'ambrosia2026' : '1234');
    const isMasterFallback = found.role === 'super_admin' && trimmedInputPin === 'ambrosia2026';

    const isValid = trimmedInputPin === activePin || isMasterFallback;
    
    if (!isValid) {
      return { 
        success: false, 
        message: 'Incorrect PIN / Password. Please check with Admin or reset it.' 
      };
    }

    setCurrentUser(found);
    addLog('SYSTEM', 'User Logged In', `${found.full_name} authenticated with PIN (${found.phone_number})`);
    return { success: true };
  };

  const logout = () => {
    if (currentUser) {
      addLog('SYSTEM', 'User Logged Out', `${currentUser.full_name}`);
    }
    localStorage.removeItem('ambrosia_current_user');
    setCurrentUser(null);
  };
  const [kitchens, setKitchens] = useState<Kitchen[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('ambrosia_kitchens');
      if (saved) {
        try { return JSON.parse(saved); } catch (e) { console.error(e); }
      }
    }
    return mockKitchens;
  });

  const [pickupLocations, setPickupLocations] = useState<PickupLocation[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('ambrosia_pickup_locations');
      if (saved) {
        try { return JSON.parse(saved); } catch (e) { console.error(e); }
      }
    }
    return mockPickupLocations;
  });

  useEffect(() => {
    localStorage.setItem('ambrosia_kitchens', JSON.stringify(kitchens));
  }, [kitchens]);

  useEffect(() => {
    localStorage.setItem('ambrosia_pickup_locations', JSON.stringify(pickupLocations));
  }, [pickupLocations]);

  const addPickupLocation = (name: string, category: PickupLocation['category']) => {
    const newLoc: PickupLocation = {
      id: `loc-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name,
      category,
      is_active: true,
    };
    setPickupLocations(prev => [...prev, newLoc]);
    addLog('SYSTEM', 'Pickup Location Added', `${name} (${category.replace('_', ' ')})`);
  };

  const removePickupLocation = (id: string) => {
    setPickupLocations(prev => prev.filter(l => l.id !== id));
    addLog('SYSTEM', 'Pickup Location Removed', `ID: ${id}`);
  };

  const addKitchen = (name: string, description: string = '') => {
    const newK: Kitchen = {
      id: `k-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      name,
      description,
      is_active: true,
    };
    setKitchens(prev => [...prev, newK]);
    addLog('SYSTEM', 'Kitchen Added', name);
  };

  const removeKitchen = (id: string) => {
    setKitchens(prev => prev.filter(k => k.id !== id));
    addLog('SYSTEM', 'Kitchen Removed', `ID: ${id}`);
  };
  const [dailyRosters, setDailyRosters] = useState<Record<string, string[]>>({});

  useEffect(() => {
    const saved = localStorage.getItem('ambrosia_daily_rosters');
    if (saved) {
      try { 
        setDailyRosters(JSON.parse(saved)); 
        return;
      } catch (e) { console.error(e); }
    }
    const today = new Date().toISOString().split('T')[0];
    setDailyRosters({
      [today]: ['u5', 'u6'], // Default Deepu & Suresh on duty today
    });
  }, []);

  const [todayStr, setTodayStr] = useState<string>('');

  useEffect(() => {
    setTodayStr(new Date().toISOString().split('T')[0]);
  }, []);

  const onDutyDrivers = dailyRosters[todayStr] || ['u5', 'u6'];

  useEffect(() => {
    if (Object.keys(dailyRosters).length > 0) {
      localStorage.setItem('ambrosia_daily_rosters', JSON.stringify(dailyRosters));
    }
  }, [dailyRosters]);

  useEffect(() => {
    localStorage.setItem('ambrosia_orders_v3', JSON.stringify(orders));
    if (isInitialSyncDone.current && !isRemoteUpdateInProgress.current && isSupabaseConfigured && supabase) {
      supabase.from('system_settings').upsert({
        key: 'ambrosia_orders_v3',
        value: orders,
        updated_at: new Date().toISOString()
      }).then();
    }
  }, [orders]);

  useEffect(() => {
    localStorage.setItem('ambrosia_logs_v3', JSON.stringify(logs));
    if (isInitialSyncDone.current && !isRemoteUpdateInProgress.current && isSupabaseConfigured && supabase) {
      supabase.from('system_settings').upsert({
        key: 'ambrosia_logs_v3',
        value: logs,
        updated_at: new Date().toISOString()
      }).then();
    }
  }, [logs]);

  useEffect(() => {
    localStorage.setItem('ambrosia_admin_settings', JSON.stringify(settingsConfig));
    if (isInitialSyncDone.current && !isRemoteUpdateInProgress.current && isSupabaseConfigured && supabase) {
      supabase.from('system_settings').upsert({
        key: 'ambrosia_admin_settings',
        value: settingsConfig,
        updated_at: new Date().toISOString()
      }).then();
    }
  }, [settingsConfig]);

  useEffect(() => {
    localStorage.setItem('ambrosia_kitchens', JSON.stringify(kitchens));
    if (isInitialSyncDone.current && !isRemoteUpdateInProgress.current && isSupabaseConfigured && supabase) {
      supabase.from('system_settings').upsert({
        key: 'ambrosia_kitchens',
        value: kitchens,
        updated_at: new Date().toISOString()
      }).then();
    }
  }, [kitchens]);

  useEffect(() => {
    localStorage.setItem('ambrosia_pickup_locations', JSON.stringify(pickupLocations));
    if (isInitialSyncDone.current && !isRemoteUpdateInProgress.current && isSupabaseConfigured && supabase) {
      supabase.from('system_settings').upsert({
        key: 'ambrosia_pickup_locations',
        value: pickupLocations,
        updated_at: new Date().toISOString()
      }).then();
    }
  }, [pickupLocations]);

  useEffect(() => {
    if (Object.keys(dailyRosters).length > 0) {
      localStorage.setItem('ambrosia_daily_rosters', JSON.stringify(dailyRosters));
      if (isInitialSyncDone.current && !isRemoteUpdateInProgress.current && isSupabaseConfigured && supabase) {
        supabase.from('system_settings').upsert({
          key: 'ambrosia_daily_rosters',
          value: dailyRosters,
          updated_at: new Date().toISOString()
        }).then();
      }
    }
  }, [dailyRosters]);

  // Initial load from Supabase & Realtime subscription
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    const client = supabase;

    // 1. Initial fetch from Supabase
    client.from('system_settings').select('*').then(({ data, error }) => {
      if (error || !data) {
        isInitialSyncDone.current = true;
        return;
      }
      isRemoteUpdateInProgress.current = true;
      data.forEach(item => {
        if (item.key === 'ambrosia_orders_v3' && Array.isArray(item.value)) {
          setOrders(item.value);
        } else if (item.key === 'ambrosia_logs_v3' && Array.isArray(item.value)) {
          setLogs(item.value);
        } else if (item.key === 'ambrosia_admin_settings' && item.value) {
          setSettingsConfig(item.value);
        } else if (item.key === 'ambrosia_kitchens' && Array.isArray(item.value)) {
          setKitchens(item.value);
        } else if (item.key === 'ambrosia_pickup_locations' && Array.isArray(item.value)) {
          setPickupLocations(item.value);
        } else if (item.key === 'ambrosia_daily_rosters' && item.value) {
          setDailyRosters(item.value);
        } else if (item.key === 'ambrosia_team_users' && Array.isArray(item.value) && item.value.length > 0) {
          setUsers(item.value);
        }
      });
      setTimeout(() => {
        isRemoteUpdateInProgress.current = false;
        isInitialSyncDone.current = true;
      }, 50);
    });

    // 2. Realtime listener across all devices / drivers / kitchens
    const channel = client
      .channel('schema-db-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'system_settings'
        },
        payload => {
          if (payload.new && (payload.new as any).key) {
            const { key, value } = payload.new as any;
            isRemoteUpdateInProgress.current = true;
            if (remoteTimerRef.current) clearTimeout(remoteTimerRef.current);

            if (key === 'ambrosia_orders_v3' && Array.isArray(value)) {
              setOrders(value);
            } else if (key === 'ambrosia_logs_v3' && Array.isArray(value)) {
              setLogs(value);
            } else if (key === 'ambrosia_admin_settings' && value) {
              setSettingsConfig(value);
            } else if (key === 'ambrosia_kitchens' && Array.isArray(value)) {
              setKitchens(value);
            } else if (key === 'ambrosia_pickup_locations' && Array.isArray(value)) {
              setPickupLocations(value);
            } else if (key === 'ambrosia_daily_rosters' && value) {
              setDailyRosters(value);
            } else if (key === 'ambrosia_team_users' && Array.isArray(value) && value.length > 0) {
              setUsers(value);
            }

            // Keep the remote guard active for 300ms across all microtasks so React rendering doesn't trigger echo writes
            remoteTimerRef.current = setTimeout(() => {
              isRemoteUpdateInProgress.current = false;
            }, 300);
          }
        }
      )
      .subscribe();

    return () => {
      if (remoteTimerRef.current) clearTimeout(remoteTimerRef.current);
      client.removeChannel(channel);
    };
  }, []);

  const updateSettingsConfig = (newConfig: AdminSettingsConfig) => {
    setSettingsConfig(newConfig);
    addLog(
      'SYSTEM', 
      'Admin Settings Updated', 
      `Slots: ${newConfig.openingTime}-${newConfig.closingTime} (${newConfig.slotDurationHours}h), Drivers: ${newConfig.totalDeliveryEmployees}, Free: ${newConfig.freeRadiusKm}km`
    );
  };

  const addLog = (orderId: string, action: string, details?: string) => {
    const newLog: OrderLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      order_id: orderId,
      timestamp: new Date().toISOString(),
      user_name: currentUser ? currentUser.full_name : 'System/Anonymous',
      user_role: currentUser ? currentUser.role : 'super_admin',
      action,
      details,
    };
    setLogs(prev => [newLog, ...prev]);
  };

  const setCurrentUserRole = (role: UserProfile['role']) => {
    const found = users.find(u => u.role === role);
    if (found) setCurrentUser(found);
  };

  const createOrder = (orderData: Omit<Order, 'id' | 'created_at' | 'updated_at' | 'pending_amount'>) => {
    const id = `ord-${Date.now()}`;
    const pending_amount = orderData.payment_status === 'credit' 
      ? orderData.total_amount 
      : Math.max(0, orderData.total_amount - orderData.advance_paid);

    const newOrder: Order = {
      ...orderData,
      id,
      pending_amount,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      items: orderData.items.map(item => ({
        ...item,
        id: item.id || `itm-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        order_id: id,
      }))
    };
    setOrders(prev => [newOrder, ...prev]);
    addLog(id, 'Order Created', `Tally SO: ${newOrder.tally_so_number} for ${newOrder.customer_name} (Type: ${newOrder.order_type})`);
  };

  const updateOrder = (orderId: string, updatedFields: Partial<Order>, editSummary?: string) => {
    setOrders(prev => prev.map(order => {
      if (order.id !== orderId) return order;
      
      const newTotal = updatedFields.total_amount !== undefined ? updatedFields.total_amount : order.total_amount;
      const newAdvance = updatedFields.advance_paid !== undefined ? updatedFields.advance_paid : order.advance_paid;
      const newPaymentStatus = updatedFields.payment_status || order.payment_status;
      const newPending = newPaymentStatus === 'credit' ? newTotal : Math.max(0, newTotal - newAdvance);

      return {
        ...order,
        ...updatedFields,
        total_amount: newTotal,
        advance_paid: newAdvance,
        pending_amount: newPending,
        payment_status: newPaymentStatus,
        is_edited_flag: true,
        edited_summary: editSummary || `Modified by ${currentUser?.full_name || 'Staff'}`,
        updated_at: new Date().toISOString(),
      };
    }));
    addLog(orderId, 'Order Edited by Customer Care', editSummary || 'Order details updated');
  };

  const cancelOrder = (orderId: string, reason: string) => {
    setOrders(prev => prev.map(order => {
      if (order.id !== orderId) return order;
      return {
        ...order,
        status: 'cancelled',
        special_notes: `CANCELLED: ${reason} (by ${currentUser?.full_name || 'Staff'})`,
        updated_at: new Date().toISOString(),
      };
    }));
    addLog(orderId, 'Order Cancelled', `Reason: ${reason}`);
  };

  const updateOrderStatus = (orderId: string, status: OrderStatus, additionalData?: Partial<Order>, actionNote?: string) => {
    setOrders(prev => prev.map(order => {
      if (order.id !== orderId) return order;
      const now = new Date().toISOString();
      return {
        ...order,
        status,
        ready_at: status === 'ready_for_pickup' ? (order.ready_at || now) : order.ready_at,
        delivered_at: ['delivered', 'collected'].includes(status) ? (order.delivered_at || now) : order.delivered_at,
        ...(additionalData || {}),
        updated_at: now,
      };
    }));
    addLog(orderId, `Status changed to ${status.toUpperCase().replace(/_/g, ' ')}`, actionNote);
  };

  const updateItemStatus = (orderId: string, itemId: string, status: ItemStatus, kitchenId?: string, photoUrl?: string) => {
    setOrders(prev => prev.map(order => {
      if (order.id !== orderId) return order;
      
      const updatedItems = order.items.map(itm => {
        if (itm.id !== itemId) return itm;
        return {
          ...itm,
          status,
          ...(kitchenId ? { kitchen_id: kitchenId } : {}),
          ...(photoUrl ? { photo_url: photoUrl } : {}),
          ready_at: status === 'ready' ? (itm.ready_at || new Date().toISOString()) : itm.ready_at,
        };
      });

      const allItemsReady = updatedItems.every(i => i.status === 'ready');
      const now = new Date().toISOString();

      return {
        ...order,
        items: updatedItems,
        ready_at: allItemsReady ? (order.ready_at || now) : order.ready_at,
        status: allItemsReady && order.status === 'preparing' ? 'ready_for_pickup' : order.status,
        updated_at: now,
      };
    }));
    addLog(orderId, `Item status updated to ${status}`, `Item ID: ${itemId}`);
  };

  const assignVehicleOrDriver = (orderId: string, assignmentType: AssignmentType, driverUserId?: string, thirdPartyRef?: string) => {
    setOrders(prev => prev.map(order => {
      if (order.id !== orderId) return order;
      return {
        ...order,
        assignment_type: assignmentType,
        assigned_delivery_user_id: assignmentType === 'driver' ? driverUserId : undefined,
        third_party_reference: thirdPartyRef,
        updated_at: new Date().toISOString(),
      };
    }));

    const driverName = users.find(u => u.id === driverUserId)?.full_name;
    const desc = assignmentType === 'driver' 
      ? `Assigned to Rider ${driverName || ''}` 
      : assignmentType === 'four_wheeler' 
      ? 'Allocated 4-Wheeler Cab' 
      : 'Booked via Porter / Uber';
    addLog(orderId, 'Vehicle/Delivery Assignment', desc);
  };

  const getOnDutyDriversForDate = (date: string): string[] => {
    return dailyRosters[date] || [];
  };

  const toggleDriverDuty = (driverUserId: string, targetDate?: string) => {
    const dateKey = targetDate || new Date().toISOString().split('T')[0];
    const currentOnDuty = dailyRosters[dateKey] || [];
    const isNowDuty = !currentOnDuty.includes(driverUserId);
    
    const updated = isNowDuty 
      ? [...currentOnDuty, driverUserId] 
      : currentOnDuty.filter(id => id !== driverUserId);

    setDailyRosters(prev => ({
      ...prev,
      [dateKey]: updated,
    }));

    const driver = users.find(u => u.id === driverUserId);
    addLog(
      'ROSTER', 
      `Driver Duty: ${driver?.full_name} (${dateKey})`, 
      isNowDuty ? 'Marked ON DUTY' : 'Marked OFF DUTY (Reverted assigned orders to Unassigned)'
    );

    // If driver is marked OFF duty, automatically unassign any active orders assigned to them on this date!
    if (!isNowDuty) {
      setOrders(prev => prev.map(order => {
        if (
          order.order_type === 'home_delivery' &&
          order.delivery_date === dateKey &&
          order.assigned_delivery_user_id === driverUserId &&
          !['delivered', 'cancelled'].includes(order.status)
        ) {
          return {
            ...order,
            assignment_type: 'unassigned',
            assigned_delivery_user_id: undefined,
            updated_at: new Date().toISOString(),
          };
        }
        return order;
      }));
    }
  };

  const markDelivered = (orderId: string, paymentCollected: number, paymentMode: PaymentMode) => {
    setOrders(prev => prev.map(order => {
      if (order.id !== orderId) return order;
      const finalPending = order.payment_status === 'credit' 
        ? order.pending_amount 
        : Math.max(0, order.pending_amount - paymentCollected);
      const now = new Date().toISOString();
      return {
        ...order,
        status: 'delivered',
        delivered_at: order.delivered_at || now,
        delivery_payment_collected: paymentCollected,
        delivery_payment_mode: paymentMode,
        pending_amount: finalPending,
        payment_status: finalPending <= 0 ? 'paid' : order.payment_status,
        updated_at: now,
      };
    }));
    addLog(orderId, 'Delivered to Customer', `Collected: ₹${paymentCollected} via ${paymentMode.toUpperCase()}`);
  };

  const markCollected = (orderId: string, collectionTime?: string) => {
    setOrders(prev => prev.map(order => {
      if (order.id !== orderId) return order;
      const now = new Date().toISOString();
      const effectiveDeliveredAt = collectionTime || order.delivered_at || now;
      return {
        ...order,
        status: 'collected',
        delivered_at: effectiveDeliveredAt,
        pending_amount: order.payment_status === 'credit' ? order.pending_amount : 0,
        payment_status: order.payment_status === 'credit' ? 'credit' : 'paid',
        updated_at: now,
      };
    }));
    const timeDetail = collectionTime 
      ? `Marked collected at ${new Date(collectionTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}`
      : 'Customer handed over cake at outlet counter';
    addLog(orderId, 'Outlet Order Collected', timeDetail);
  };

  const rescheduleOrderDate = (orderId: string, newDate: string, newSlot?: string) => {
    setOrders(prev => prev.map(order => {
      if (order.id !== orderId) return order;
      const now = new Date().toISOString();
      const slot = newSlot || order.delivery_time_slot;
      const [start] = slot.split('-').map(s => s.trim());
      const [h, m] = (start || '12:00').split(':').map(Number);
      const target = new Date(`${newDate}T00:00:00`);
      target.setHours(isNaN(h) ? 12 : h, isNaN(m) ? 0 : m, 0, 0);

      return {
        ...order,
        delivery_date: newDate,
        delivery_time_slot: slot,
        target_delivery_time: target.toISOString(),
        updated_at: now,
      };
    }));
    addLog(orderId, 'Order Rescheduled', `Rescheduled from Day Closeout to ${newDate} (${newSlot || 'Same Slot'})`);
  };

  const updateTallySINumber = (orderId: string, tallySINumber: string) => {
    setOrders(prev => prev.map(order => {
      if (order.id !== orderId) return order;
      return {
        ...order,
        tally_si_number: tallySINumber,
        updated_at: new Date().toISOString(),
      };
    }));
    addLog(orderId, 'Tally SI Number Recorded', `Invoice: ${tallySINumber}`);
  };

  const closeDriverDay = (driverUserId: string) => {
    setOrders(prev => prev.map(order => {
      if (order.assigned_delivery_user_id === driverUserId && order.status === 'delivered') {
        return {
          ...order,
          driver_day_closed: true,
          driver_day_closed_at: new Date().toISOString(),
        };
      }
      return order;
    }));
    const driver = users.find(u => u.id === driverUserId);
    addLog('CLOSEOUT', `Driver Day Closed: ${driver?.full_name}`, `Collections settled with Delivery Lead`);
  };

  const closeAdminDayReconciliation = () => {
    setOrders(prev => prev.map(order => {
      if (['delivered', 'collected'].includes(order.status)) {
        return {
          ...order,
          admin_day_reconciled: true,
        };
      }
      return order;
    }));
    addLog('CLOSEOUT', 'Daily Collections Reconciled with Main Cashier', 'All card, UPI, and cash accounts handed over.');
  };

  return (
    <AppContext.Provider value={{
      orders,
      logs,
      currentUser,
      authInitialized,
      users,
      addUser,
      updateUserPin,
      removeUser,
      logout,
      loginWithPin,
      kitchens,
      pickupLocations,
      setKitchens,
      setPickupLocations,
      addPickupLocation,
      removePickupLocation,
      addKitchen,
      removeKitchen,
      onDutyDrivers,
      getOnDutyDriversForDate,
      settingsConfig,
      updateSettingsConfig,
      setCurrentUserRole,
      setCurrentUser,
      addLog,
      createOrder,
      updateOrder,
      cancelOrder,
      updateOrderStatus,
      updateItemStatus,
      assignVehicleOrDriver,
      toggleDriverDuty,
      markDelivered,
      markCollected,
      rescheduleOrderDate,
      updateTallySINumber,
      closeDriverDay,
      closeAdminDayReconciliation,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};
