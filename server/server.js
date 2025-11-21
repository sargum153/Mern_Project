// --- Server Dependencies ---
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const PORT = 4000; // MUST match the client's SERVER_URL ('http://localhost:4000')

// Configure Socket.IO server with CORS enabled for the Next.js client
const io = new Server(server, {
    // This is CRITICAL for allowing your Next.js app (on localhost:3000)
    // to connect to this server (on localhost:4000)
    cors: {
        origin: "http://localhost:3000", 
        methods: ["GET", "POST"]
    }
});

// --- Server State Management ---
// Tracks the Socket ID of the single client waiting for a partner.
let waitingClient = null; 
// Map to track paired connections: Key = Client ID, Value = Partner ID.
const pairedClients = new Map(); 

// --- Helper Functions ---

/**
 * Sends the current total number of connected users to all clients.
 */
function broadcastUserCount() {
    const totalClients = io.engine.clientsCount;
    io.emit('userCountUpdate', totalClients);
    console.log(`[Status] Total connected clients: ${totalClients}`);
}

/**
 * Finds the partner's Socket ID for a given client ID.
 * @param {string} clientId The ID of the client.
 * @returns {string | undefined} The partner's ID or undefined.
 */
function getPartnerId(clientId) {
    return pairedClients.get(clientId);
}

/**
 * Pairs two clients, updates the pairedClients map, and notifies them.
 * @param {object} socket1 The first socket object (the one waiting).
 * @param {object} socket2 The second socket object (the one just connected).
 */
function pairClients(socket1, socket2) {
    // Store pairing relationship (A -> B and B -> A)
    pairedClients.set(socket1.id, socket2.id);
    pairedClients.set(socket2.id, socket1.id);

    // Notify the first client (A)
    socket1.emit('message', { 
        senderId: 'System', 
        text: '🎉 You have been paired! Say hello to your stranger.' 
    });

    // Notify the second client (B)
    socket2.emit('message', { 
        senderId: 'System', 
        text: '🎉 You have been paired! Say hello to your stranger.' 
    });

    console.log(`[Pairing] Paired ${socket1.id} with ${socket2.id}`);
}

/**
 * Cleans up pairing state when a client disconnects.
 * If the disconnected client had a partner, the partner is put back in the waiting queue.
 * @param {string} disconnectedId The ID of the socket that disconnected.
 *d */
function cleanupPairing(disconnectedId) {
    const partnerId = getPartnerId(disconnectedId);

    // 1. Check if the disconnected client was the one waiting
    if (waitingClient === disconnectedId) {
        waitingClient = null;
        console.log(`[Cleanup] Removed ${disconnectedId} from waiting queue.`);
    }

    // 2. Check if the disconnected client was paired
    else if (partnerId) {
        // Remove both pairings from the map
        pairedClients.delete(disconnectedId);
        pairedClients.delete(partnerId);

        // Notify the surviving partner
        const partnerSocket = io.sockets.sockets.get(partnerId);
        if (partnerSocket) {
            partnerSocket.emit('message', { 
                senderId: 'System', 
                text: '😢 Your stranger has disconnected. Click Connect to find a new partner.' 
            });
            
            // Automatically put the surviving partner back in the waiting queue 
            waitingClient = partnerId;
            partnerSocket.emit('message', { 
                senderId: 'System', 
                text: 'Waiting for a new stranger to connect...' 
            });
            console.log(`[Cleanup] Partner ${partnerId} is now waiting for a new client.`);
        }
        
        console.log(`[Cleanup] Unpaired ${disconnectedId} and ${partnerId}.`);
    }
}


// --- Socket.IO Connection Handler ---

io.on('connection', (socket) => {
    console.log(`[Connect] Client connected: ${socket.id}`);
    broadcastUserCount();

    // -----------------------------------------------------------
    // 1. 'requestPairing' Event (Triggered by FE Connect button)
    // -----------------------------------------------------------
    socket.on('requestPairing', () => {
        console.log(`[Action] Client ${socket.id} requested pairing.`);
        
        // Don't pair if the client is already in the waiting list or already paired
        if (waitingClient === socket.id || getPartnerId(socket.id)) {
            socket.emit('message', { 
                senderId: 'System', 
                text: 'You are already looking for a partner or already paired.' 
            });
            return;
        }

        if (waitingClient) {
            // Found a waiting partner!
            const partnerSocket = io.sockets.sockets.get(waitingClient);
            
            if (partnerSocket) {
                // Pair them
                pairClients(partnerSocket, socket);
                waitingClient = null; // Clear the waiting queue
            } else {
                 // The waiting client ID is stale (disconnected without cleanup), set new client as waiting
                waitingClient = socket.id;
                socket.emit('message', { 
                    senderId: 'System', 
                    text: 'Waiting for a stranger to connect...' 
                });
            }

        } else {
            // No one is waiting
            waitingClient = socket.id;
            socket.emit('message', { 
                senderId: 'System', 
                text: 'Waiting for a stranger to connect...' 
            });
            console.log(`[Waiting] ${socket.id} is now waiting.`);
        }
    });

    // -----------------------------------------------------------
    // 2. 'sendMessage' Event
    // -----------------------------------------------------------
    socket.on('sendMessage', (data) => {
        const { text } = data;
        const partnerId = getPartnerId(socket.id);

        if (partnerId) {
            // Send message only to the partner
            io.to(partnerId).emit('message', {
                // The partner will see the message sender as 'Stranger'
                senderId: 'Stranger', 
                text: text
            });
            console.log(`[Message] From ${socket.id} to ${partnerId}: ${text.substring(0, 30)}...`);
        } else {
            // If client sends message but is not paired
            socket.emit('message', { 
                senderId: 'System', 
                text: 'You are not currently paired. Click Connect to find a partner.' 
            });
        }
    });

    // -----------------------------------------------------------
    // 3. 'disconnect' Event
    // -----------------------------------------------------------
    socket.on('disconnect', () => {
        console.log(`[Disconnect] Client disconnected: ${socket.id}`);
        cleanupPairing(socket.id); // Handle unpairing
        broadcastUserCount(); // Update everyone's user count
    });
});


// Start the Express server
server.listen(PORT, () => {
    console.log(`\n--- Stranger Chat Server Running ---`);
    console.log(`\nListening on http://localhost:${PORT}`);
    console.log(`\nTo test, open two client windows on http://localhost:3000 and click 'Connect'.\n`);
});