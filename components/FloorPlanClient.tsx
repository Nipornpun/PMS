'use client';

import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';

interface Room {
  roomno: string;
  roomtype?: string;
  planid: string;
  posicol: number;
  posirow: number;
  floorid?: string;
  rbuilding?: string;
  hk_status?: string;
  fo_status?: string;
  rm_status?: string;
  disturb_status?: string;
  inspected_status?: string;
  maid_id?: string;
  cleantime?: string;
  bed_qty?: number;
  rmview?: string;
  bedtype?: string;
  extrabedtype?: string;
}

interface FloorPlan {
  code: string;
  description: string;
  recid: number;
  picture?: Buffer;
  width?: number;
  height?: number;
  rooms: Room[];
}

interface Booking {
  id: number;
  roomno: string;
  guestName: string;
  arrive: string;
  depart: string;
  status: string;
}

export default function FloorPlanClient() {
  const searchParams = useSearchParams();
  const [db, setDb] = useState(searchParams.get('db') || 'hhakfo');
  const [floorPlans, setFloorPlans] = useState<FloorPlan[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [roomStatuses, setRoomStatuses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 600 });

  // Room status colors
  const getRoomColor = (room: Room, booking?: Booking, roomStatus?: any) => {
    // Priority 1: Room status detail (HU, OO, OI)
    if (roomStatus) {
      switch (roomStatus.code) {
        case 'HU': return '#FFF3E0'; // Maintenance - Light orange
        case 'OO': return '#424242'; // Out of Order - Dark gray
        case 'OI': return '#9C27B0'; // Out of Inventory - Purple
        default: break;
      }
    }

    // Priority 2: Booking status
    if (booking) {
      switch (booking.status) {
        case 'checked_in': return '#4CAF50'; // Green
        case 'reserved': return '#2196F3'; // Blue
        case 'no_show': return '#FF9800'; // Orange
        default: return '#9E9E9E'; // Gray
      }
    }

    // Priority 3: Housekeeping status
    switch (room.hk_status) {
      case 'clean': return '#E8F5E8'; // Light green
      case 'dirty': return '#FFCDD2'; // Light red
      default: return '#F5F5F5'; // Light gray
    }
  };

  const getRoomIcon = (room: Room, booking?: Booking) => {
    if (room.disturb_status === 'Y') return '🚫';
    if (room.inspected_status === 'Y') return '✅';
    if (booking?.status === 'checked_in') return '👤';
    if (room.hk_status === 'out_of_order') return '🔧';
    if (room.hk_status === 'maintenance') return '⚠️';
    return '';
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const today = new Date().toISOString().split('T')[0];
      const [floorRes, bookingsRes, statusRes] = await Promise.all([
        fetch(`/api/floorplan?db=${encodeURIComponent(db)}`),
        fetch(`/api/bookings?db=${encodeURIComponent(db)}&date=${today}`),
        fetch(`/api/roomstatus?db=${encodeURIComponent(db)}&start=${today}&end=${today}`)
      ]);

      const floorData = await floorRes.json();
      const bookingsData = await bookingsRes.json();
      const statusData = await statusRes.json();

      setFloorPlans(floorData.floorPlans || []);
      setBookings(bookingsData.bookings || []);
      setRoomStatuses(statusData.items || []);
      
      if (!selectedPlan && floorData.floorPlans?.length > 0) {
        setSelectedPlan(floorData.floorPlans[0].code);
      }
    } catch (error) {
      console.error('Error fetching floor plan data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [db]);

  const drawFloorPlan = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const currentPlan = floorPlans.find(p => p.code === selectedPlan);
    if (!currentPlan) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Set canvas background
    ctx.fillStyle = '#f8f9fa';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw background image if available
    if (currentPlan.picture) {
      // Note: In a real implementation, you'd need to convert the Buffer to an image
      // For now, we'll just draw a placeholder background
      ctx.fillStyle = '#e9ecef';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    // Draw rooms
    currentPlan.rooms.forEach(room => {
      const booking = bookings.find(b => b.roomno === room.roomno);
      const roomStatus = roomStatuses.find(s => s.roomno === room.roomno);
      const x = room.posicol;
      const y = room.posirow;
      const roomWidth = 60;
      const roomHeight = 40;

      // Draw room rectangle
      ctx.fillStyle = getRoomColor(room, booking, roomStatus);
      ctx.fillRect(x, y, roomWidth, roomHeight);

      // Draw room border
      ctx.strokeStyle = selectedRoom === room.roomno ? '#007bff' : '#666';
      ctx.lineWidth = selectedRoom === room.roomno ? 3 : 1;
      ctx.strokeRect(x, y, roomWidth, roomHeight);

      // Draw room number
      ctx.fillStyle = '#000';
      ctx.font = 'bold 10px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(room.roomno, x + roomWidth/2, y + roomHeight/2 - 5);

      // Draw room type
      ctx.font = '8px Arial';
      ctx.fillText(room.roomtype || '', x + roomWidth/2, y + roomHeight/2 + 5);

      // Draw guest name if occupied
      if (booking) {
        ctx.font = '7px Arial';
        ctx.fillStyle = '#333';
        const guestName = booking.guestName.length > 8 ? 
          booking.guestName.substring(0, 8) + '...' : booking.guestName;
        ctx.fillText(guestName, x + roomWidth/2, y + roomHeight/2 + 15);
      }

      // Draw status icon
      const icon = getRoomIcon(room, booking);
      if (icon) {
        ctx.font = '12px Arial';
        ctx.fillText(icon, x + roomWidth - 10, y + 15);
      }
    });
  };

  useEffect(() => {
    drawFloorPlan();
  }, [selectedPlan, floorPlans, bookings, selectedRoom]);

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const currentPlan = floorPlans.find(p => p.code === selectedPlan);
    if (!currentPlan) return;

    // Find clicked room
    const clickedRoom = currentPlan.rooms.find(room => {
      const roomWidth = 60;
      const roomHeight = 40;
      return x >= room.posicol && x <= room.posicol + roomWidth &&
             y >= room.posirow && y <= room.posirow + roomHeight;
    });

    setSelectedRoom(clickedRoom ? clickedRoom.roomno : null);
  };

  const updateRoomStatus = async (roomno: string, updates: any) => {
    try {
      const response = await fetch(`/api/roomstatus`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          db,
          roomno,
          status_date: new Date().toISOString().split('T')[0],
          ...updates
        })
      });

      if (response.ok) {
        await fetchData();
      }
    } catch (error) {
      console.error('Error updating room status:', error);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-lg">Loading floor plans...</div>
      </div>
    );
  }

  const currentPlan = floorPlans.find(p => p.code === selectedPlan);
  const selectedRoomData = currentPlan?.rooms.find(r => r.roomno === selectedRoom);

  return (
    <div className="p-4 max-w-full" style={{ marginLeft: '20px' }}>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Housekeeping Floor Plan</h1>
        
        <div className="flex gap-4 items-center">
          <select 
            value={db} 
            onChange={(e) => setDb(e.target.value)}
            className="border rounded px-3 py-2"
          >
            <option value="hhakfo">hhakfo</option>
            <option value="hhakfo_back">hhakfo_back</option>
          </select>
          
          <select
            value={selectedPlan || ''}
            onChange={(e) => setSelectedPlan(e.target.value)}
            className="border rounded px-3 py-2"
          >
            <option value="">Select Floor Plan</option>
            {floorPlans.map(plan => (
              <option key={plan.code} value={plan.code}>
                {plan.code} - {plan.description}
              </option>
            ))}
          </select>
          
          <button
            onClick={fetchData}
            className="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600"
          >
            Refresh
          </button>
        </div>
      </div>

      {currentPlan && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Floor Plan Canvas */}
          <div className="lg:col-span-3">
            <div className="border rounded-lg p-4 bg-white">
              <h3 className="text-lg font-semibold mb-4">
                {currentPlan.code} - {currentPlan.description}
              </h3>
              
              <div className="relative overflow-auto border rounded" style={{ maxHeight: '600px' }}>
                <canvas
                  ref={canvasRef}
                  width={canvasSize.width}
                  height={canvasSize.height}
                  onClick={handleCanvasClick}
                  className="cursor-pointer"
                  style={{ minWidth: '800px', minHeight: '600px' }}
                />
              </div>

              {/* Legend */}
              <div className="mt-4 p-3 bg-gray-50 rounded">
                <h4 className="font-semibold mb-2">Legend</h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                  <div className="flex items-center gap-1">
                    <div className="w-3 h-3 bg-green-500 rounded"></div>
                    <span>Occupied</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="w-3 h-3 bg-blue-500 rounded"></div>
                    <span>Reserved</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="w-3 h-3" style={{backgroundColor: '#E8F5E8'}}></div>
                    <span>Clean</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="w-3 h-3" style={{backgroundColor: '#FFCDD2'}}></div>
                    <span>Dirty</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="w-3 h-3" style={{backgroundColor: '#FFF3E0'}}></div>
                    <span>HU - Maintenance</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="w-3 h-3" style={{backgroundColor: '#424242'}}></div>
                    <span>OO - Out of Order</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="w-3 h-3" style={{backgroundColor: '#9C27B0'}}></div>
                    <span>OI - Out of Inventory</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span>🚫</span>
                    <span>Do Not Disturb</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span>✅</span>
                    <span>Inspected</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span>👤</span>
                    <span>Guest In Room</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Room Details Panel */}
          <div className="lg:col-span-1">
            {selectedRoomData ? (
              <div className="border rounded-lg p-4 bg-white">
                <h3 className="text-lg font-semibold mb-4">Room {selectedRoomData.roomno}</h3>
                
                <div className="space-y-3 text-sm">
                  <div>
                    <strong>Type:</strong> {selectedRoomData.roomtype}
                  </div>
                  <div>
                    <strong>Floor:</strong> {selectedRoomData.floorid}
                  </div>
                  <div>
                    <strong>Building:</strong> {selectedRoomData.rbuilding}
                  </div>
                  <div>
                    <strong>HK Status:</strong> {selectedRoomData.hk_status}
                  </div>
                  <div>
                    <strong>FO Status:</strong> {selectedRoomData.fo_status}
                  </div>
                  <div>
                    <strong>Maid:</strong> {selectedRoomData.maid_id || 'Unassigned'}
                  </div>
                  {(() => {
                    const roomStatus = roomStatuses.find(s => s.roomno === selectedRoomData.roomno);
                    return roomStatus ? (
                      <div>
                        <strong>Status Detail:</strong> {roomStatus.code} - {roomStatus.description}
                      </div>
                    ) : null;
                  })()}
                </div>

                <div className="mt-6 space-y-2">
                  <h4 className="font-semibold">Quick Actions</h4>
                  
                  <button
                    onClick={() => updateRoomStatus(selectedRoomData.roomno, { hk_status: 'clean' })}
                    className="w-full bg-green-500 text-white px-3 py-2 rounded text-sm hover:bg-green-600"
                  >
                    Set Clean
                  </button>
                  
                  <button
                    onClick={() => updateRoomStatus(selectedRoomData.roomno, { hk_status: 'dirty' })}
                    className="w-full bg-red-500 text-white px-3 py-2 rounded text-sm hover:bg-red-600"
                  >
                    Set Dirty
                  </button>
                  
                  <button
                    onClick={() => updateRoomStatus(selectedRoomData.roomno, { inspected_status: 'Y' })}
                    className="w-full bg-blue-500 text-white px-3 py-2 rounded text-sm hover:bg-blue-600"
                  >
                    Mark Inspected
                  </button>
                  
                  <button
                    onClick={() => updateRoomStatus(selectedRoomData.roomno, { hk_status: 'out_of_order' })}
                    className="w-full bg-gray-700 text-white px-3 py-2 rounded text-sm hover:bg-gray-800"
                  >
                    Set Out of Order
                  </button>
                </div>

                <div className="mt-4">
                  <label className="block text-sm font-medium mb-1">Do Not Disturb</label>
                  <select
                    value={selectedRoomData.disturb_status || 'N'}
                    onChange={(e) => updateRoomStatus(selectedRoomData.roomno, { disturb_status: e.target.value })}
                    className="w-full border rounded px-2 py-1 text-sm"
                  >
                    <option value="N">No</option>
                    <option value="Y">Yes</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="border rounded-lg p-4 bg-gray-50 text-center text-gray-500">
                Click on a room to view details and actions
              </div>
            )}
          </div>
        </div>
      )}

      {!currentPlan && floorPlans.length === 0 && (
        <div className="text-center text-gray-500 mt-8">
          No floor plans found. Please check your database configuration.
        </div>
      )}
    </div>
  );
}
