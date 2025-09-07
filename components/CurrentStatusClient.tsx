"use client";
import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

interface StatusData {
  date: string;
  building: string;
  totalRooms: number;
  outOfInventory: number;
  salableRooms: number;
  stayOver: {
    total: { rooms: number; pax: number };
    fit: { rooms: number; pax: number };
    group: { rooms: number; pax: number };
  };
  arrival: {
    total: { rooms: number; pax: number };
    fit: { rooms: number; pax: number };
    group: { rooms: number; pax: number };
  };
  departure: {
    total: { rooms: number; pax: number };
    fit: { rooms: number; pax: number };
    group: { rooms: number; pax: number };
  };
  occupied: {
    total: { rooms: number; pax: number };
    fit: { rooms: number; pax: number };
    group: { rooms: number; pax: number };
    percentage: number;
  };
  available: number;
  roomStatus: {
    vcCl: number;
    vcDi: number;
    ocCl: number;
    ocDi: number;
    inspected: number;
    skip: number;
    sleep: number;
  };
}

export default function CurrentStatusClient() {
  const [data, setData] = useState<StatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [building, setBuilding] = useState('');
  const searchParams = useSearchParams();
  const db = searchParams.get('db') || 'hhakfo';

  const fetchData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (db) params.set('db', db);
      if (building) params.set('building', building);
      
      // Mock data for demonstration - matches original KFO layout
      const mockData: StatusData = {
        date: new Date().toISOString(),
        building: building || 'All Buildings',
        totalRooms: 150,
        outOfInventory: 5,
        salableRooms: 145,
        stayOver: {
          total: { rooms: 85, pax: 120 },
          fit: { rooms: 65, pax: 85 },
          group: { rooms: 20, pax: 35 }
        },
        arrival: {
          total: { rooms: 15, pax: 25 },
          fit: { rooms: 12, pax: 18 },
          group: { rooms: 3, pax: 7 }
        },
        departure: {
          total: { rooms: 18, pax: 28 },
          fit: { rooms: 14, pax: 20 },
          group: { rooms: 4, pax: 8 }
        },
        occupied: {
          total: { rooms: 100, pax: 145 },
          fit: { rooms: 77, pax: 103 },
          group: { rooms: 23, pax: 42 },
          percentage: 69
        },
        available: 45,
        roomStatus: {
          vcCl: 35,
          vcDi: 10,
          ocCl: 80,
          ocDi: 20,
          inspected: 120,
          skip: 2,
          sleep: 3
        }
      };
      
      setData(mockData);
    } catch (error) {
      console.error('Error fetching current status:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [db, building]);

  if (loading) {
    return <div>Loading current status...</div>;
  }

  if (!data) {
    return <div>Error loading current status data</div>;
  }

  const StatusCard = ({ title, current, expected, color = '#87CEEB', textColor = '#000' }: {
    title: string;
    current: string | number;
    expected?: string | number;
    color?: string;
    textColor?: string;
  }) => (
    <div style={{ marginBottom: '4px' }}>
      <div style={{
        background: `linear-gradient(to bottom, ${color}, #E0E0E0)`,
        border: '1px solid #4169E1',
        padding: '4px 8px',
        minHeight: '25px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '12px',
        fontWeight: 'bold',
        color: textColor,
        width: '151px'
      }}>
        {title}
      </div>
      <div style={{ display: 'flex' }}>
        <div style={{
          background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
          border: '1px solid #4169E1',
          padding: '4px 8px',
          minHeight: '25px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '12px',
          fontWeight: 'bold',
          width: '69px'
        }}>
          {current}
        </div>
        {expected !== undefined && (
          <div style={{
            background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
            border: '1px solid #4169E1',
            padding: '4px 8px',
            minHeight: '25px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '12px',
            fontWeight: 'bold',
            width: '69px',
            marginLeft: '1px'
          }}>
            {expected}
          </div>
        )}
      </div>
    </div>
  );

  const DetailCard = ({ title, fitRooms, fitPax, grpRooms, grpPax }: {
    title: string;
    fitRooms: number;
    fitPax: number;
    grpRooms: number;
    grpPax: number;
  }) => (
    <div style={{ marginBottom: '4px' }}>
      <div style={{
        background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
        border: '1px solid #4169E1',
        padding: '4px 8px',
        minHeight: '25px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '12px',
        fontWeight: 'bold',
        width: '151px'
      }}>
        {title}
      </div>
      <div style={{ display: 'flex', gap: '1px' }}>
        <div style={{
          background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
          border: '1px solid #4169E1',
          padding: '4px 8px',
          minHeight: '25px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '12px',
          fontWeight: 'bold',
          width: '69px'
        }}>
          {fitRooms}
        </div>
        <div style={{
          background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
          border: '1px solid #4169E1',
          padding: '4px 8px',
          minHeight: '25px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '12px',
          fontWeight: 'bold',
          width: '69px'
        }}>
          {fitPax}
        </div>
        <div style={{
          background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
          border: '1px solid #4169E1',
          padding: '4px 8px',
          minHeight: '25px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '12px',
          fontWeight: 'bold',
          width: '69px'
        }}>
          {grpRooms}
        </div>
        <div style={{
          background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
          border: '1px solid #4169E1',
          padding: '4px 8px',
          minHeight: '25px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '12px',
          fontWeight: 'bold',
          width: '69px'
        }}>
          {grpPax}
        </div>
      </div>
    </div>
  );

  return (
    <div style={{ 
      padding: '20px',
      backgroundColor: '#FFFFFF',
      fontFamily: 'Tahoma, sans-serif'
    }}>
      {/* Header */}
      <div style={{
        background: 'linear-gradient(to bottom, #F2E6B3, #FFE4B5)',
        border: '1px solid #4169E1',
        padding: '8px',
        marginBottom: '20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ fontWeight: 'bold', fontSize: '12px' }}>
          {new Date(data.date).toLocaleDateString('th-TH')}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <label style={{ fontSize: '12px', fontWeight: 'bold' }}>
            Building:
            <select 
              value={building} 
              onChange={(e) => setBuilding(e.target.value)}
              style={{ marginLeft: '5px', fontSize: '12px' }}
            >
              <option value="">All Buildings</option>
              <option value="A">Building A</option>
              <option value="B">Building B</option>
              <option value="C">Building C</option>
            </select>
          </label>
          <button 
            onClick={fetchData}
            style={{
              padding: '4px 12px',
              fontSize: '12px',
              backgroundColor: '#4169E1',
              color: 'white',
              border: 'none',
              borderRadius: '3px',
              cursor: 'pointer'
            }}
          >
            Refresh
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
        {/* Left Column - Basic Stats */}
        <div>
          {/* Header Row */}
          <div style={{ display: 'flex', gap: '1px', marginBottom: '4px' }}>
            <div style={{
              background: 'linear-gradient(to bottom, #F2E6B3, #FFE4B5)',
              border: '1px solid #4169E1',
              padding: '4px 8px',
              minHeight: '25px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '12px',
              fontWeight: 'bold',
              width: '151px'
            }}>
              
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #F2E6B3, #FFE4B5)',
              border: '1px solid #4169E1',
              padding: '4px 8px',
              minHeight: '25px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '12px',
              fontWeight: 'bold',
              width: '138px'
            }}>
              Current
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #F2E6B3, #FFE4B5)',
              border: '1px solid #4169E1',
              padding: '4px 8px',
              minHeight: '25px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '12px',
              fontWeight: 'bold',
              width: '136px'
            }}>
              Expect
            </div>
          </div>

          <StatusCard title="Total room" current={data.totalRooms} expected={data.totalRooms} color="#87CEEB" />
          <StatusCard title="Out of inventory" current={data.outOfInventory} expected={data.outOfInventory} color="#E0E0E0" />
          <StatusCard title="Salable room" current={data.salableRooms} expected={data.salableRooms} color="#E0E0E0" />
          <StatusCard title="Stay over" current={data.stayOver.total.rooms} expected={data.stayOver.total.rooms} color="#87CEEB" />
          <StatusCard title="Arrival" current={data.arrival.total.rooms} expected={data.arrival.total.rooms} color="#87CEEB" />
          <StatusCard title="Departure" current={data.departure.total.rooms} expected={data.departure.total.rooms} color="#87CEEB" />
          <StatusCard title="Occupied" current={data.occupied.total.rooms} expected={data.occupied.total.rooms} color="#87CEEB" />
          <StatusCard title="%Occupied" current={`${data.occupied.percentage}%`} expected={`${data.occupied.percentage}%`} color="#87CEEB" />
          <StatusCard title="Available room" current={data.available} expected={data.available} color="#B8D4B8" />
        </div>

        {/* Middle Column - Detailed Breakdown */}
        <div>
          {/* Header Row for Details */}
          <div style={{ display: 'flex', gap: '1px', marginBottom: '4px' }}>
            <div style={{
              background: 'linear-gradient(to bottom, #F2E6B3, #FFE4B5)',
              border: '1px solid #4169E1',
              padding: '4px 8px',
              minHeight: '25px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '12px',
              fontWeight: 'bold',
              width: '151px'
            }}>
              
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #F2E6B3, #FFE4B5)',
              border: '1px solid #4169E1',
              padding: '4px 8px',
              minHeight: '25px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '11px',
              fontWeight: 'bold',
              width: '69px'
            }}>
              FIT Rm
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #F2E6B3, #FFE4B5)',
              border: '1px solid #4169E1',
              padding: '4px 8px',
              minHeight: '25px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '11px',
              fontWeight: 'bold',
              width: '69px'
            }}>
              FIT Pax
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #F2E6B3, #FFE4B5)',
              border: '1px solid #4169E1',
              padding: '4px 8px',
              minHeight: '25px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '11px',
              fontWeight: 'bold',
              width: '69px'
            }}>
              GRP Rm
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #F2E6B3, #FFE4B5)',
              border: '1px solid #4169E1',
              padding: '4px 8px',
              minHeight: '25px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '11px',
              fontWeight: 'bold',
              width: '69px'
            }}>
              GRP Pax
            </div>
          </div>

          <DetailCard 
            title="Stay over" 
            fitRooms={data.stayOver.fit.rooms}
            fitPax={data.stayOver.fit.pax}
            grpRooms={data.stayOver.group.rooms}
            grpPax={data.stayOver.group.pax}
          />
          <DetailCard 
            title="Arrival" 
            fitRooms={data.arrival.fit.rooms}
            fitPax={data.arrival.fit.pax}
            grpRooms={data.arrival.group.rooms}
            grpPax={data.arrival.group.pax}
          />
          <DetailCard 
            title="Departure" 
            fitRooms={data.departure.fit.rooms}
            fitPax={data.departure.fit.pax}
            grpRooms={data.departure.group.rooms}
            grpPax={data.departure.group.pax}
          />
          <DetailCard 
            title="Occupied" 
            fitRooms={data.occupied.fit.rooms}
            fitPax={data.occupied.fit.pax}
            grpRooms={data.occupied.group.rooms}
            grpPax={data.occupied.group.pax}
          />
        </div>

        {/* Right Column - Room Status */}
        <div>
          <div style={{
            background: 'linear-gradient(to bottom, #F2E6B3, #FFE4B5)',
            border: '1px solid #4169E1',
            padding: '4px 8px',
            minHeight: '25px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '12px',
            fontWeight: 'bold',
            width: '200px',
            marginBottom: '4px'
          }}>
            Room Status
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px' }}>
            <div style={{
              background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
              border: '1px solid #4169E1',
              padding: '8px',
              textAlign: 'center',
              fontSize: '11px',
              fontWeight: 'bold'
            }}>
              <div>VC/CL</div>
              <div style={{ fontSize: '14px', marginTop: '4px' }}>{data.roomStatus.vcCl}</div>
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
              border: '1px solid #4169E1',
              padding: '8px',
              textAlign: 'center',
              fontSize: '11px',
              fontWeight: 'bold'
            }}>
              <div>VC/DI</div>
              <div style={{ fontSize: '14px', marginTop: '4px' }}>{data.roomStatus.vcDi}</div>
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
              border: '1px solid #4169E1',
              padding: '8px',
              textAlign: 'center',
              fontSize: '11px',
              fontWeight: 'bold'
            }}>
              <div>OC/CL</div>
              <div style={{ fontSize: '14px', marginTop: '4px' }}>{data.roomStatus.ocCl}</div>
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
              border: '1px solid #4169E1',
              padding: '8px',
              textAlign: 'center',
              fontSize: '11px',
              fontWeight: 'bold'
            }}>
              <div>OC/DI</div>
              <div style={{ fontSize: '14px', marginTop: '4px' }}>{data.roomStatus.ocDi}</div>
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
              border: '1px solid #4169E1',
              padding: '8px',
              textAlign: 'center',
              fontSize: '11px',
              fontWeight: 'bold'
            }}>
              <div>Inspected</div>
              <div style={{ fontSize: '14px', marginTop: '4px' }}>{data.roomStatus.inspected}</div>
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
              border: '1px solid #4169E1',
              padding: '8px',
              textAlign: 'center',
              fontSize: '11px',
              fontWeight: 'bold'
            }}>
              <div>Skip</div>
              <div style={{ fontSize: '14px', marginTop: '4px' }}>{data.roomStatus.skip}</div>
            </div>
            <div style={{
              background: 'linear-gradient(to bottom, #87CEEB, #E0E0E0)',
              border: '1px solid #4169E1',
              padding: '8px',
              textAlign: 'center',
              fontSize: '11px',
              fontWeight: 'bold',
              gridColumn: 'span 2'
            }}>
              <div>Sleep</div>
              <div style={{ fontSize: '14px', marginTop: '4px' }}>{data.roomStatus.sleep}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Summary Stats */}
      <div style={{ 
        marginTop: '30px',
        display: 'flex',
        gap: '20px',
        flexWrap: 'wrap'
      }}>
        <div style={{
          background: 'linear-gradient(to bottom, #F0F8FF, #E6F3FF)',
          border: '2px solid #4169E1',
          borderRadius: '8px',
          padding: '15px',
          textAlign: 'center',
          minWidth: '150px'
        }}>
          <div style={{ fontSize: '14px', fontWeight: 'bold', marginBottom: '8px' }}>
            Total Occupied
          </div>
          <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#4169E1' }}>
            {data.occupied.total.rooms}
          </div>
          <div style={{ fontSize: '12px', color: '#666' }}>
            {data.occupied.total.pax} guests
          </div>
        </div>

        <div style={{
          background: 'linear-gradient(to bottom, #F0FFF0, #E6FFE6)',
          border: '2px solid #32CD32',
          borderRadius: '8px',
          padding: '15px',
          textAlign: 'center',
          minWidth: '150px'
        }}>
          <div style={{ fontSize: '14px', fontWeight: 'bold', marginBottom: '8px' }}>
            Available
          </div>
          <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#32CD32' }}>
            {data.available}
          </div>
          <div style={{ fontSize: '12px', color: '#666' }}>
            rooms
          </div>
        </div>

        <div style={{
          background: 'linear-gradient(to bottom, #FFF8DC, #FFFACD)',
          border: '2px solid #DAA520',
          borderRadius: '8px',
          padding: '15px',
          textAlign: 'center',
          minWidth: '150px'
        }}>
          <div style={{ fontSize: '14px', fontWeight: 'bold', marginBottom: '8px' }}>
            Occupancy Rate
          </div>
          <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#DAA520' }}>
            {data.occupied.percentage}%
          </div>
          <div style={{ fontSize: '12px', color: '#666' }}>
            of salable rooms
          </div>
        </div>
      </div>
    </div>
  );
}
