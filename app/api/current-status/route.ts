import { NextRequest, NextResponse } from 'next/server';
import mysql from 'mysql2/promise';

const dbConfig = {
  host: process.env.MYSQL_HOST || 'localhost',
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: 'hhakfo',
};

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const db = searchParams.get('db') || 'hhakfo';
  const building = searchParams.get('building') || '';

  try {
    const connection = await mysql.createConnection({
      ...dbConfig,
      database: db,
    });

    // Get hotel date from config
    const [configRows] = await connection.execute('SELECT HOTEL_DATE FROM config LIMIT 1');
    const hotelDate = (configRows as any[])[0]?.HOTEL_DATE || new Date();

    // Get total rooms
    const [totalRoomsRows] = await connection.execute(
      building 
        ? 'SELECT COUNT(*) as total FROM roommaster WHERE building = ?'
        : 'SELECT COUNT(*) as total FROM roommaster',
      building ? [building] : []
    );
    const totalRooms = (totalRoomsRows as any[])[0]?.total || 0;

    // Get Out of Inventory (OI) rooms
    const [oiRoomsRows] = await connection.execute(
      building
        ? 'SELECT COUNT(*) as count FROM roomstatus WHERE status = "OI" AND building = ?'
        : 'SELECT COUNT(*) as count FROM roomstatus WHERE status = "OI"',
      building ? [building] : []
    );
    const oiRooms = (oiRoomsRows as any[])[0]?.count || 0;

    // Calculate salable rooms
    const salableRooms = totalRooms - oiRooms;

    // Get guest status data for calculations
    const guestStatusQuery = building
      ? `SELECT * FROM gueststatus WHERE building = ? AND (ARRIVE <= ? OR DEPART >= ?)`
      : `SELECT * FROM gueststatus WHERE (ARRIVE <= ? OR DEPART >= ?)`;
    
    const params = building 
      ? [building, hotelDate, hotelDate]
      : [hotelDate, hotelDate];

    const [guestStatusRows] = await connection.execute(guestStatusQuery, params);
    const guestStatus = guestStatusRows as any[];

    // Initialize counters
    let stayOverRooms = 0, stayOverPax = 0;
    let arrivalRooms = 0, arrivalPax = 0;
    let departureRooms = 0, departurePax = 0;
    let occupiedRooms = 0, occupiedPax = 0;
    let fitStayOver = 0, fitStayOverPax = 0;
    let grpStayOver = 0, grpStayOverPax = 0;
    let fitArrival = 0, fitArrivalPax = 0;
    let grpArrival = 0, grpArrivalPax = 0;
    let fitDeparture = 0, fitDeparturePax = 0;
    let grpDeparture = 0, grpDeparturePax = 0;
    let fitOccupied = 0, fitOccupiedPax = 0;
    let grpOccupied = 0, grpOccupiedPax = 0;

    // Process guest status data
    for (const guest of guestStatus) {
      const category = guest.btype;
      const rooms = guest.rmqty || 1;
      const pax = guest.paxadult || 1;
      const status = guest.status;
      const arriveDate = new Date(guest.ARRIVE);
      const departDate = new Date(guest.DEPART);
      const currentDate = new Date(hotelDate);

      // Stay over calculation
      if (arriveDate < currentDate && (category === 'FD' || category === 'GD')) {
        stayOverRooms += rooms;
        stayOverPax += pax;
        
        if (category === 'FD' || category === 'FT') {
          fitStayOver += rooms;
          fitStayOverPax += pax;
        }
        if (category === 'GD' || category === 'GT') {
          grpStayOver += rooms;
          grpStayOverPax += pax;
        }
      }

      // Arrival calculation
      if (arriveDate.toDateString() === currentDate.toDateString()) {
        if (status === 'I' || status === 'O') {
          arrivalRooms += rooms;
          arrivalPax += pax;
          
          if (category === 'FD' || category === 'FT') {
            fitArrival += rooms;
            fitArrivalPax += pax;
          }
          if (category === 'GD' || category === 'GT') {
            grpArrival += rooms;
            grpArrivalPax += pax;
          }
        }
      }

      // Departure calculation
      if (departDate.toDateString() === currentDate.toDateString()) {
        if (status === 'O') {
          departureRooms += rooms;
          departurePax += pax;
          
          if (category === 'FD' || category === 'FT') {
            fitDeparture += rooms;
            fitDeparturePax += pax;
          }
          if (category === 'GD' || category === 'GT') {
            grpDeparture += rooms;
            grpDeparturePax += pax;
          }
        }
      }

      // Occupied calculation
      if (status === 'I') {
        occupiedRooms += rooms;
        occupiedPax += pax;
        
        if (category === 'FD' || category === 'FT') {
          fitOccupied += rooms;
          fitOccupiedPax += pax;
        }
        if (category === 'GD' || category === 'GT') {
          grpOccupied += rooms;
          grpOccupiedPax += pax;
        }
      }
    }

    // Get room status data
    const [roomStatusRows] = await connection.execute(
      building
        ? 'SELECT status, COUNT(*) as count FROM roomstatus WHERE building = ? GROUP BY status'
        : 'SELECT status, COUNT(*) as count FROM roomstatus GROUP BY status'
      , building ? [building] : []
    );
    const roomStatusData = roomStatusRows as any[];

    const roomStatus = {
      vcCl: roomStatusData.find(r => r.status === 'VC')?.count || 0,
      vcDi: roomStatusData.find(r => r.status === 'VD')?.count || 0,
      ocCl: roomStatusData.find(r => r.status === 'OC')?.count || 0,
      ocDi: roomStatusData.find(r => r.status === 'OD')?.count || 0,
      inspected: roomStatusData.find(r => r.status === 'IN')?.count || 0,
      skip: roomStatusData.find(r => r.status === 'SK')?.count || 0,
      sleep: roomStatusData.find(r => r.status === 'SL')?.count || 0,
    };

    const occupancyPercentage = totalRooms > 0 ? Math.round((occupiedRooms / salableRooms) * 100) : 0;
    const availableRooms = salableRooms - occupiedRooms;

    await connection.end();

    return NextResponse.json({
      date: hotelDate,
      building: building || 'All Buildings',
      totalRooms,
      outOfInventory: oiRooms,
      salableRooms,
      stayOver: {
        total: { rooms: stayOverRooms, pax: stayOverPax },
        fit: { rooms: fitStayOver, pax: fitStayOverPax },
        group: { rooms: grpStayOver, pax: grpStayOverPax }
      },
      arrival: {
        total: { rooms: arrivalRooms, pax: arrivalPax },
        fit: { rooms: fitArrival, pax: fitArrivalPax },
        group: { rooms: grpArrival, pax: grpArrivalPax }
      },
      departure: {
        total: { rooms: departureRooms, pax: departurePax },
        fit: { rooms: fitDeparture, pax: fitDeparturePax },
        group: { rooms: grpDeparture, pax: grpDeparturePax }
      },
      occupied: {
        total: { rooms: occupiedRooms, pax: occupiedPax },
        fit: { rooms: fitOccupied, pax: fitOccupiedPax },
        group: { rooms: grpOccupied, pax: grpOccupiedPax },
        percentage: occupancyPercentage
      },
      available: availableRooms,
      roomStatus
    });

  } catch (error) {
    console.error('Current status API error:', error);
    return NextResponse.json({ error: 'Failed to fetch current status data' }, { status: 500 });
  }
}
