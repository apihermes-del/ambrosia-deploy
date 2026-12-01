import { UserProfile, Kitchen, PickupLocation, Order, OrderLog } from '@/types';

export const mockUsers: UserProfile[] = [
  { id: 'u_admin_owner', full_name: 'Rishikesh (Ambrosia owner)', phone_number: '+91 77362 82122', role: 'super_admin', is_active: true, department: 'Management / Ownership' },
  { id: 'usr-1795182720109-vpe1', full_name: 'Aswathy', phone_number: '+91 8089601689', role: 'super_admin', department: 'super admin', pin: '0806', must_reset_pin: false, is_active: true },
];

export const mockKitchens: Kitchen[] = [
  { id: 'k1', name: 'Kitchen 1 - Base Sponge & Baking', description: 'Handles base sponge, chocolate, vanilla baking', is_active: true },
  { id: 'k2', name: 'Kitchen 2 - Setting, Icing & Custom Decor', description: 'Whipping, icing, fondant art, photo print', is_active: true },
  { id: 'k3', name: 'Kitchen 3 - Pastries & Desserts', description: 'Dry tea cakes, cupcakes, cookies', is_active: true },
];

export const mockPickupLocations: PickupLocation[] = [
  { id: 'loc1', name: 'Cake Section Chiller (Dispatch)', category: 'cake_section', is_active: true },
  { id: 'loc2', name: 'Outlet Chiller 1 (Left)', category: 'outlet_chiller', is_active: true },
  { id: 'loc3', name: 'Outlet Chiller 2 (Right)', category: 'outlet_chiller', is_active: true },
  { id: 'loc4', name: 'Outlet Counter Display', category: 'outlet_counter', is_active: true },
];

export const initialOrders: Order[] = [];

export const initialLogs: OrderLog[] = [];
