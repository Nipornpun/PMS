'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

interface Room {
  roomno: string;
  roomtype?: string;
  floorid?: string;
  rbuilding?: string;
  posirow?: number;
  posicol?: number;
  hk_status?: string;
  fo_status?: string;
  rm_status?: string;
  disturb_status?: string;
  inspected_status?: string;
  maid_id?: string;
  cleantime?: string;
  bed_qty?: number;
  rmview?: string;
}

interface RoomStatus {
  roomno: string;
  status_date: string;
  hk_status: string;
  fo_status: string;
  rm_status: string;
  disturb_status: string;
  inspected_status: string;
  maid_id: string;
  cleantime: string;
  remark?: string;
}

interface Booking {
  id: number;
  roomno: string;
  guestName: string;
  arrive: string;
  depart: string;
  status: string;
}

export default function HousekeepingClient() {
  const searchParams = useSearchParams();
  const [db, setDb] = useState(searchParams.get('db') || 'hhakfo');
  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomStatuses, setRoomStatuses] = useState<RoomStatus[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null);
  const [showLegend, setShowLegend] = useState(false);

  // Room status colors
  const getStatusColor = (room: Room, booking?: Booking) => {
    if (booking) {
      // Room is occupied
      switch (booking.status) {
        case 'checked_in': return '#4CAF50'; // Green
        case 'reserved': return '#2196F3'; // Blue
        case 'no_show': return '#FF9800'; // Orange
        default: return '#9E9E9E'; // Gray
      }
    }

    // Room is vacant
    switch (room.hk_status) {
      case 'clean': return '#E8F5E8'; // Light green
      case 'dirty': return '#FFEBEE'; // Light red
      case 'out_of_order': return '#424242'; // Dark gray
      case 'maintenance': return '#FFF3E0'; // Light orange
      default: return '#F5F5F5'; // Light gray
    }
  };

  const getStatusIcon = (room: Room, booking?: Booking) => {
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
      const [roomsRes, statusRes, bookingsRes] = await Promise.all([
        fetch(`/api/rooms?db=${encodeURIComponent(db)}`),
        fetch(`/api/roomstatus?db=${encodeURIComponent(db)}`),
        fetch(`/api/bookings?db=${encodeURIComponent(db)}&date=${new Date().toISOString().split('T')[0]}`)
      ]);

      const roomsData = await roomsRes.json();
      const statusData = await statusRes.json();
      const bookingsData = await bookingsRes.json();

      setRooms(roomsData.rooms || []);
      setRoomStatuses(statusData.statuses || []);
      setBookings(bookingsData.bookings || []);
    } catch (error) {
      console.error('Error fetching housekeeping data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [db]);

  const updateRoomStatus = async (roomno: string, updates: Partial<RoomStatus>) => {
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
        await fetchData(); // Refresh data
      }
    } catch (error) {
      console.error('Error updating room status:', error);
    }
  };

  const handleRoomClick = (roomno: string) => {
    setSelectedRoom(selectedRoom === roomno ? null : roomno);
  };

  const handleStatusChange = (roomno: string, field: keyof RoomStatus, value: string) => {
    updateRoomStatus(roomno, { [field]: value });
  };

  const getRoomBooking = (roomno: string) => {
    return bookings.find(b => b.roomno === roomno);
  };

  const groupRoomsByFloor = () => {
    const floors: { [key: string]: Room[] } = {};
    rooms.forEach(room => {
      const floor = room.floorid || 'Unknown';
      if (!floors[floor]) floors[floor] = [];
      floors[floor].push(room);
    });
    return floors;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-lg">Loading housekeeping data...</div>
      </div>
    );
  }

  const floors = groupRoomsByFloor();

  return (
    <div className="p-4 max-w-full">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Housekeeping</h1>
        
        <div className="flex gap-4 items-center">
          <select 
            value={db} 
            onChange={(e) => setDb(e.target.value)}
            className="border rounded px-3 py-2"
          >
            <option value="hhakfo">hhakfo</option>
            <option value="hhakfo_back">hhakfo_back</option>
          </select>
          
          <button
            onClick={() => setShowLegend(!showLegend)}
            className="bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600"
          >
            {showLegend ? 'Hide' : 'Show'} Legend
          </button>
          
          <a
            href={`/housekeeping/floorplan?db=${encodeURIComponent(db)}`}
            className="bg-purple-500 text-white px-4 py-2 rounded hover:bg-purple-600 no-underline"
          >
            Floor Plan View
          </a>
          
          <button
            onClick={fetchData}
            className="bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600"
          >
            Refresh
          </button>
        </div>
      </div>

      {showLegend && (
        <div className="mb-6 p-4 bg-gray-50 rounded-lg">
          <h3 className="font-semibold mb-3">Room Status Legend</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-green-500 rounded"></div>
              <span>Occupied - Checked In</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-blue-500 rounded"></div>
              <span>Reserved</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4" style={{backgroundColor: '#E8F5E8'}}></div>
              <span>Vacant Clean</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4" style={{backgroundColor: '#FFEBEE'}}></div>
              <span>Vacant Dirty</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 bg-gray-800 rounded"></div>
              <span>Out of Order</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4" style={{backgroundColor: '#FFF3E0'}}></div>
              <span>Maintenance</span>
            </div>
            <div className="flex items-center gap-2">
              <span>🚫</span>
              <span>Do Not Disturb</span>
            </div>
            <div className="flex items-center gap-2">
              <span>✅</span>
              <span>Inspected</span>
            </div>
          </div>
        </div>
      )}

      <div className="space-y-6">
        {Object.entries(floors).map(([floor, floorRooms]) => (
          <div key={floor} className="border rounded-lg p-4">
            <h2 className="text-lg font-semibold mb-4">Floor {floor}</h2>
            
            <div className="grid grid-cols-6 md:grid-cols-10 lg:grid-cols-15 gap-2">
              {floorRooms
                .sort((a, b) => a.roomno.localeCompare(b.roomno))
                .map(room => {
                  const booking = getRoomBooking(room.roomno);
                  const isSelected = selectedRoom === room.roomno;
                  
                  return (
                    <div
                      key={room.roomno}
                      className={`
                        relative border-2 rounded-lg p-2 cursor-pointer transition-all
                        ${isSelected ? 'border-blue-500 shadow-lg' : 'border-gray-300'}
                        hover:shadow-md
                      `}
                      style={{ backgroundColor: getStatusColor(room, booking) }}
                      onClick={() => handleRoomClick(room.roomno)}
                    >
                      <div className="text-center">
                        <div className="font-bold text-sm">{room.roomno}</div>
                        <div className="text-xs text-gray-600">{room.roomtype}</div>
                        {booking && (
                          <div className="text-xs truncate mt-1" title={booking.guestName}>
                            {booking.guestName}
                          </div>
                        )}
                        <div className="text-lg">{getStatusIcon(room, booking)}</div>
                      </div>
                    </div>
                  );
                })}
            </div>

            {selectedRoom && floorRooms.find(r => r.roomno === selectedRoom) && (
              <div className="mt-4 p-4 bg-white border rounded-lg shadow">
                <h3 className="font-semibold mb-3">Room {selectedRoom} - Quick Actions</h3>
                
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <button
                    onClick={() => handleStatusChange(selectedRoom, 'hk_status', 'clean')}
                    className="bg-green-500 text-white px-3 py-2 rounded hover:bg-green-600"
                  >
                    Set Clean
                  </button>
                  
                  <button
                    onClick={() => handleStatusChange(selectedRoom, 'hk_status', 'dirty')}
                    className="bg-red-500 text-white px-3 py-2 rounded hover:bg-red-600"
                  >
                    Set Dirty
                  </button>
                  
                  <button
                    onClick={() => handleStatusChange(selectedRoom, 'inspected_status', 'Y')}
                    className="bg-blue-500 text-white px-3 py-2 rounded hover:bg-blue-600"
                  >
                    Mark Inspected
                  </button>
                  
                  <button
                    onClick={() => handleStatusChange(selectedRoom, 'hk_status', 'out_of_order')}
                    className="bg-gray-700 text-white px-3 py-2 rounded hover:bg-gray-800"
                  >
                    Set Out of Order
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">Do Not Disturb</label>
                    <select
                      value={floorRooms.find(r => r.roomno === selectedRoom)?.disturb_status || 'N'}
                      onChange={(e) => handleStatusChange(selectedRoom, 'disturb_status', e.target.value)}
                      className="w-full border rounded px-3 py-2"
                    >
                      <option value="N">No</option>
                      <option value="Y">Yes</option>
                    </select>
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium mb-1">Maid ID</label>
                    <input
                      type="text"
                      value={floorRooms.find(r => r.roomno === selectedRoom)?.maid_id || ''}
                      onChange={(e) => handleStatusChange(selectedRoom, 'maid_id', e.target.value)}
                      className="w-full border rounded px-3 py-2"
                      placeholder="Enter maid ID"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
