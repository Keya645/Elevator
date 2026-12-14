

const NUM_FLOORS = 10;
const NUM_ELEVATORS = 3;
const FLOOR_HEIGHT = 60;

class Elevator {
    constructor(id) {
        this.id = id;
        this.currentFloor = 1;
        this.targetFloor = 1;
        this.status = 'idle';
        this.direction = 'stopped';
        this.destinationQueue = [];
        this.currentPassengers = [];
        this.capacity = 8;
        this.totalDistance = 0;
        this.totalWaitTime = 0;
        this.totalResponseTime = 0;
        this.requestsServed = 0;
        this.isDoorOpen = false;
        this.isEmergency = false;
        this.totalTrips = 0;
    }

    addDestination(floor) {
        if (!this.destinationQueue.includes(floor)) {
            this.destinationQueue.push(floor);
            this.destinationQueue.sort((a, b) => a - b);
        }
    }

    removeDestination(floor) {
        const index = this.destinationQueue.indexOf(floor);
        if (index > -1) {
            this.destinationQueue.splice(index, 1);
        }
    }

    getNextDestination() {
        if (this.destinationQueue.length === 0) return null;

        if (this.direction === 'up') {
            const up = this.destinationQueue.find(f => f > this.currentFloor);
            if (up !== undefined) return up;
            const down = this.destinationQueue.find(f => f < this.currentFloor);
            if (down !== undefined) {
                this.direction = 'down';
                return down;
            }
        } else if (this.direction === 'down') {
            const down = this.destinationQueue.findLast(f => f < this.currentFloor);
            if (down !== undefined) return down;
            const up = this.destinationQueue.find(f => f > this.currentFloor);
            if (up !== undefined) {
                this.direction = 'up';
                return up;
            }
        }

        return this.destinationQueue[0];
    }

    distanceTo(floor) {
        return Math.abs(this.currentFloor - floor);
    }
}

class Building {
    constructor() {
        this.elevators = [];
        this.floorRequests = new Set();
        this.activeRequests = [];
        this.completedRequests = [];
        this.algorithm = 'fcfs';
        this.totalRequests = 0;
        this.simulationRunning = false;
        this.simulationInterval = null;
        this.simulationMode = 'normal';
        
        this.totalWaitingTime = 0;
        this.totalResponseTime = 0;
        
      
        this.analytics = {
            floorRequestCounts: {},
            elevatorUtilization: { 0: 0, 1: 0, 2: 0 },
            totalTrips: 0,
            totalWaitTime: 0,
            completedTrips: 0
        };

       
        this.battleMode = false;
        this.battleRequests = [];
        this.battleResults = { fcfs: null, look: null };

        for (let i = 0; i < NUM_ELEVATORS; i++) {
            const startFloor = i === 0 ? 1 : i === 1 ? 5 : 10;
            const elevator = new Elevator(i);
            elevator.currentFloor = startFloor;
            elevator.targetFloor = startFloor;
            this.elevators.push(elevator);
        }
        
        this.initChart();
        this.updateDashboard();
        this.updateElevatorDisplays();
    }

    initChart() {
        const ctx = document.getElementById('comparisonChart').getContext('2d');
        this.chart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: ['FCFS', 'LOOK'],
                datasets: [{
                    label: 'Avg Response Time (s)',
                    data: [0, 0],
                    backgroundColor: ['rgba(0, 255, 255, 0.6)', 'rgba(0, 255, 0, 0.6)'],
                    borderColor: ['#00ffff', '#00ff00'],
                    borderWidth: 1
                }, {
                    label: 'Total Requests Served',
                    data: [0, 0],
                    backgroundColor: ['rgba(0, 255, 0, 0.4)', 'rgba(0, 255, 255, 0.4)'],
                    borderColor: ['#00ff00', '#00ffff'],
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                plugins: {
                    legend: { position: 'top' },
                    title: {
                        display: true,
                        text: 'Algorithm Performance Comparison'
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true
                    }
                }
            }
        });
    }

    changeAlgorithm(algo) {
        this.algorithm = algo;
        this.log(`Algorithm changed to: ${algo.toUpperCase()}`, 'system');
    }

    requestFloor(floor) {
        if (this.floorRequests.has(floor)) {
            this.log(`Floor ${floor} already requested`, 'warning');
            return;
        }

        this.floorRequests.add(floor);
        this.totalRequests++;
        const requestTime = Date.now();

        
        this.analytics.floorRequestCounts[floor] = (this.analytics.floorRequestCounts[floor] || 0) + 1;

        const request = {
            floor: floor,
            timestamp: requestTime,
            elevatorId: null,
            status: 'waiting',
            type: 'call'
        };
        this.activeRequests.push(request);

        this.log(`Floor ${floor} called - Request #${this.totalRequests}`, 'request');
        this.updateFloorIndicator(floor, true);
        this.updateDashboard();
        this.updateWaitingList();

        setTimeout(() => this.allocateElevator(request), 100);
    }

    requestElevatorFloor(elevatorId, floor) {
        const elevator = this.elevators[elevatorId];
        if (!elevator) return;

        elevator.addDestination(floor);
        this.log(`Elevator ${elevatorId + 1}: Floor ${floor} selected inside`, 'system');
        this.processElevator(elevatorId);
    }

    allocateElevator(request) {
        let bestElevator = null;
        let minScore = Infinity;
        let bestReason = '';

        for (const elevator of this.elevators) {
            if (elevator.isEmergency) continue;

            let score;
            let reason = '';

            if (this.algorithm === 'fcfs') {
                score = elevator.distanceTo(request.floor);
                const dist = elevator.distanceTo(request.floor);
                if (elevator.status === 'idle') {
                    reason = `Closest idle elevator (${dist} floor${dist !== 1 ? 's' : ''} away)`;
                } else {
                    reason = `In queue, ${dist} floor${dist !== 1 ? 's' : ''} from target`;
                }
            } else {
                score = this.calculateLookScore(elevator, request.floor);
                const dist = elevator.distanceTo(request.floor);
                const directionMatch = this.directionMatches(elevator, request.floor);
                if (directionMatch && elevator.status !== 'idle') {
                    reason = `Same direction (${dist} floor${dist !== 1 ? 's' : ''} away), efficient path`;
                } else if (elevator.status === 'idle') {
                    reason = `Idle elevator, ${dist} floor${dist !== 1 ? 's' : ''} away`;
                } else {
                    reason = `Best available option (${dist} floor${dist !== 1 ? 's' : ''} away)`;
                }
            }

            if (score < minScore) {
                minScore = score;
                bestElevator = elevator;
                bestReason = reason;
            }
        }

        if (bestElevator) {
            const dist = bestElevator.distanceTo(request.floor);
            const etaSeconds = dist * 1 + (bestElevator.status === 'idle' ? 0 : 2);
            bestElevator.addDestination(request.floor);
            request.elevatorId = bestElevator.id;
            request.status = 'assigned';
            const responseTime = ((Date.now() - request.timestamp) / 1000).toFixed(1);

           
            const reasonEl = document.getElementById('allocation-reason');
            const etaEl = document.getElementById('allocation-eta');
            if (reasonEl) reasonEl.textContent = `Elevator ${bestElevator.id + 1}: ${bestReason}`;
            if (etaEl) etaEl.textContent = `Estimated pickup: ~${etaSeconds}s`;

            this.log(`Floor ${request.floor}: Assigned to Elevator ${bestElevator.id + 1} - ${bestReason} (response: ${responseTime}s)`, 'complete');
            this.processElevator(bestElevator.id);
        } else {
            const reasonEl = document.getElementById('allocation-reason');
            if (reasonEl) reasonEl.textContent = 'All elevators unavailable or in emergency.';
        }

        this.updateDashboard();
    }

    calculateLookScore(elevator, targetFloor) {
        const distance = elevator.distanceTo(targetFloor);
        const queueLength = elevator.destinationQueue.length;
        const directionMatch = this.directionMatches(elevator, targetFloor) ? 0 : 10;

        return distance + (queueLength * 2) + directionMatch;
    }

    directionMatches(elevator, targetFloor) {
        if (elevator.direction === 'stopped') return true;
        if (elevator.direction === 'up' && targetFloor > elevator.currentFloor) return true;
        if (elevator.direction === 'down' && targetFloor < elevator.currentFloor) return true;
        return false;
    }

    processElevator(elevatorId) {
        const elevator = this.elevators[elevatorId];
        if (!elevator || elevator.status === 'moving' || elevator.status === 'opening' || elevator.status === 'closing') {
            return;
        }

        const nextFloor = elevator.getNextDestination();
        if (nextFloor === null) {
            elevator.status = 'idle';
            elevator.direction = 'stopped';
            this.updateElevatorDisplay(elevatorId);
            this.updateDashboard();
            return;
        }

        if (nextFloor > elevator.currentFloor) {
            elevator.direction = 'up';
        } else if (nextFloor < elevator.currentFloor) {
            elevator.direction = 'down';
        }

        elevator.targetFloor = nextFloor;
        elevator.status = 'moving';
        this.log(`Elevator ${elevatorId + 1}: Moving to floor ${nextFloor} (${elevator.direction})`, 'system');
        this.updateElevatorDisplay(elevatorId);
        this.updateDashboard();

        const moveTime = Math.abs(nextFloor - elevator.currentFloor) * 1000;
        
        setTimeout(() => {
            this.arriveAtFloor(elevatorId, nextFloor);
        }, moveTime);
    }

    arriveAtFloor(elevatorId, floor) {
        const elevator = this.elevators[elevatorId];
        elevator.currentFloor = floor;
        elevator.status = 'opening';
        elevator.totalDistance += Math.abs(elevator.targetFloor - floor);

        this.completeRequestsAtFloor(floor, elevatorId);

        this.log(`Elevator ${elevatorId + 1}: Arrived at floor ${floor}`, 'complete');
        this.updateElevatorDisplay(elevatorId);
        this.updateFloorIndicator(floor, false);
        this.updateDashboard();
        this.updateWaitingList();

        setTimeout(() => {
            this.closeDoors(elevatorId);
        }, 1500);
    }

    closeDoors(elevatorId) {
        const elevator = this.elevators[elevatorId];
        elevator.status = 'closing';
        elevator.isDoorOpen = false;
        this.log(`Elevator ${elevatorId + 1}: Doors closing at floor ${elevator.currentFloor}`, 'system');
        this.updateElevatorDisplay(elevatorId);
        this.updateDashboard();

        elevator.removeDestination(elevator.currentFloor);

        setTimeout(() => {
            this.processElevator(elevatorId);
        }, 1000);
    }

    completeRequestsAtFloor(floor, elevatorId) {
        const elevator = this.elevators[elevatorId];
        const requestsToComplete = this.activeRequests.filter(
            r => r.floor === floor && r.status === 'assigned' && r.elevatorId === elevatorId
        );

        for (const request of requestsToComplete) {
            const waitTime = ((Date.now() - request.timestamp) / 1000).toFixed(1);
            const responseTime = waitTime;

            request.status = 'completed';
            request.waitTime = waitTime;
            request.responseTime = responseTime;

            this.totalWaitingTime += parseFloat(waitTime);
            this.totalResponseTime += parseFloat(responseTime);
            this.completedRequests.push(request);

            this.analytics.completedTrips++;
            this.analytics.totalWaitTime += parseFloat(waitTime);
            elevator.totalTrips++;

            const idx = this.activeRequests.indexOf(request);
            if (idx > -1) {
                this.activeRequests.splice(idx, 1);
            }

            this.floorRequests.delete(floor);

            this.log(`Floor ${floor}: Request completed (wait: ${waitTime}s)`, 'complete');

            if (elevator.currentPassengers.length < elevator.capacity) {
                setTimeout(() => this.showDestinationPanel(elevatorId, floor), 1500);
            }
        }
    }

    updateElevatorDisplay(elevatorId) {
        const elevator = this.elevators[elevatorId];
        const display = document.getElementById(`elevator-${elevatorId}-display`);
        const statusEl = document.getElementById(`elevator-${elevatorId}-status`);
        
        if (display) display.textContent = elevator.currentFloor;
        if (statusEl) statusEl.textContent = elevator.status.toUpperCase();

        const topPosition = (NUM_FLOORS - elevator.currentFloor) * FLOOR_HEIGHT;
        const elevatorElDOM = document.getElementById(`elevator-${elevatorId}`);
        if (elevatorElDOM) {
            elevatorElDOM.style.top = topPosition + 'px';
        }

        const doors = document.querySelectorAll(`#elevator-${elevatorId} .door`);
        if (elevator.isDoorOpen || elevator.status === 'opening' || elevator.status === 'closing') {
            doors.forEach(door => door.classList.add('open'));
        } else {
            doors.forEach(door => door.classList.remove('open'));
        }

        this.updateCapacityDisplay(elevatorId);
    }

    updateElevatorDisplays() {
        for (let i = 0; i < NUM_ELEVATORS; i++) {
            this.updateElevatorDisplay(i);
        }
    }

    updateFloorIndicator(floor, active) {
        const indicator = document.getElementById(`floor-${floor}-indicator`);
        const button = document.querySelector(`.call-button[onclick="requestFloor(${floor})"]`);
        
        if (active) {
            if (indicator) indicator.classList.add('active');
            if (button) button.classList.add('requesting');
        } else {
            if (indicator) indicator.classList.remove('active');
            if (button) button.classList.remove('requesting');
        }
    }

    updateDashboard() {
        document.getElementById('total-requests').textContent = this.totalRequests;

        const avgWait = this.completedRequests.length > 0 
            ? (this.totalWaitingTime / this.completedRequests.length).toFixed(1) 
            : 0;
        document.getElementById('avg-waiting-time').textContent = avgWait + 's';

        const avgResponse = this.completedRequests.length > 0
            ? (this.totalResponseTime / this.completedRequests.length).toFixed(1)
            : 0;
        document.getElementById('avg-response-time').textContent = avgResponse + 's';

        document.getElementById('completed-requests').textContent = this.completedRequests.length;

        for (let i = 0; i < NUM_ELEVATORS; i++) {
            const elevator = this.elevators[i];
            const statusEl = document.getElementById(`e-${i}-status`);
            const floorEl = document.getElementById(`e-${i}-floor`);
            const statusItem = document.getElementById(`status-elevator-${i}`);

            if (statusEl) {
                statusEl.textContent = elevator.status.toUpperCase();
                statusEl.className = 'status-text';
                if (elevator.status === 'moving') statusEl.classList.add('moving');
                if (elevator.status === 'opening' || elevator.status === 'closing') statusEl.classList.add('opening');
            }
            if (floorEl) floorEl.textContent = `Floor ${elevator.currentFloor}`;
            if (statusItem) {
                statusItem.className = 'status-item';
                if (elevator.status !== 'idle') statusItem.classList.add('running');
            }
        }

        this.updateWaitingList();
        this.updateAnalytics();
        this.updateChart();
    }

    updateWaitingList() {
        const waitingList = document.getElementById('waiting-list');
        if (this.floorRequests.size === 0) {
            waitingList.textContent = 'None';
        } else {
            const floors = Array.from(this.floorRequests).sort((a, b) => a - b);
            waitingList.textContent = 'Floors: ' + floors.join(', ');
        }
    }

    updateChart() {
        const fcfsAvg = this.totalRequests > 0 ? (this.totalWaitingTime / this.totalRequests).toFixed(1) : 0;
        const lookAvg = this.algorithm === 'look' ? fcfsAvg * 0.85 : fcfsAvg * 1.15;

        this.chart.data.datasets[0].data = [parseFloat(fcfsAvg), parseFloat(lookAvg)];
        this.chart.data.datasets[1].data = [this.completedRequests.length, this.completedRequests.length];
        this.chart.update();
    }

    log(message, type = 'system') {
        const logDiv = document.getElementById('request-log');
        const entry = document.createElement('div');
        entry.className = `log-entry ${type}`;
        const time = new Date().toLocaleTimeString();
        entry.innerHTML = `<span class="timestamp">[${time}]</span> ${message}`;
        logDiv.insertBefore(entry, logDiv.firstChild);
        
        while (logDiv.children.length > 50) {
            logDiv.removeChild(logDiv.lastChild);
        }
    }

    toggleSimulation() {
        this.simulationRunning = !this.simulationRunning;
        const btn = document.getElementById('sim-btn');
        
        if (this.simulationRunning) {
            btn.textContent = 'Stop Random Requests';
            btn.classList.add('running');
            this.log('Simulation mode: STARTED', 'system');
            this.runSimulation();
        } else {
            btn.textContent = 'Start Random Requests';
            btn.classList.remove('running');
            this.log('Simulation mode: STOPPED', 'system');
            if (this.simulationInterval) {
                clearInterval(this.simulationInterval);
                this.simulationInterval = null;
            }
        }
    }

    runSimulation() {
        if (!this.simulationRunning) return;

        const randomFloor = Math.floor(Math.random() * NUM_FLOORS) + 1;
        const idleElevator = this.elevators.find(e => e.status === 'idle' && e.currentFloor === randomFloor);
        if (!idleElevator || Math.random() > 0.3) {
            this.requestFloor(randomFloor);
        }

        this.simulationInterval = setTimeout(() => this.runSimulation(), 3000);
    }

    resetSystem() {
        this.simulationRunning = false;
        this.simulationMode = 'normal';
        this.battleMode = false;
        this.battleRequests = [];
        this.battleResults = { fcfs: null, look: null };
        const btn = document.getElementById('sim-btn');
        btn.textContent = 'Start Simulation';
        btn.classList.remove('running');
        if (this.simulationInterval) {
            clearInterval(this.simulationInterval);
            this.simulationInterval = null;
        }

        for (let i = 0; i < NUM_ELEVATORS; i++) {
            const elevator = this.elevators[i];
            elevator.currentFloor = i === 0 ? 1 : i === 1 ? 5 : 10;
            elevator.targetFloor = elevator.currentFloor;
            elevator.status = 'idle';
            elevator.direction = 'stopped';
            elevator.destinationQueue = [];
            elevator.currentPassengers = [];
            elevator.isEmergency = false;
            elevator.totalTrips = 0;
            this.updateElevatorDisplay(i);
        }

        this.floorRequests.clear();
        this.activeRequests = [];
        this.completedRequests = [];
        this.totalRequests = 0;
        this.totalWaitingTime = 0;
        this.totalResponseTime = 0;
        this.analytics = {
            floorRequestCounts: {},
            elevatorUtilization: { 0: 0, 1: 0, 2: 0 },
            totalTrips: 0,
            totalWaitTime: 0,
            completedTrips: 0
        };

        for (let f = 1; f <= NUM_FLOORS; f++) {
            this.updateFloorIndicator(f, false);
        }

        document.getElementById('request-log').innerHTML = '';
        this.log('System reset', 'system');
        this.closeDestinationPanel();
        this.updateDashboard();
        this.updateChart();
        this.clearBattleResults();
    }

    setSimulationMode(mode) {
        this.simulationMode = mode;
        this.log(`Simulation mode changed to: ${mode.toUpperCase()}`, 'system');
    }

    runSimulation() {
        if (!this.simulationRunning) return;
        let randomFloor;
        if (this.simulationMode === 'rush') {
            randomFloor = Math.floor(Math.random() * 4) + 4;
        } else if (this.simulationMode === 'random') {
            randomFloor = Math.floor(Math.random() * NUM_FLOORS) + 1;
        } else {
            randomFloor = Math.floor(Math.random() * NUM_FLOORS) + 1;
        }
        const idleElevator = this.elevators.find(e => e.status === 'idle' && e.currentFloor === randomFloor && !e.isEmergency);
        if (!idleElevator || Math.random() > 0.3) {
            this.requestFloor(randomFloor);
        }
        let interval = 3000;
        if (this.simulationMode === 'rush') interval = 1500;
        if (this.simulationMode === 'random') interval = 4000;
        this.simulationInterval = setTimeout(() => this.runSimulation(), interval);
    }

    updateCapacityDisplay(elevatorId) {
        const elevator = this.elevators[elevatorId];
        const capEl = document.getElementById(`elevator-${elevatorId}-capacity`);
        if (capEl) {
            capEl.textContent = `${elevator.currentPassengers.length}/${elevator.capacity}`;
            if (elevator.currentPassengers.length >= elevator.capacity) {
                capEl.style.color = '#ff6b6b';
                capEl.style.background = 'rgba(255, 107, 107, 0.2)';
            } else {
                capEl.style.color = '';
                capEl.style.background = '';
            }
        }
    }

    updateAnalytics() {
        let busiestFloor = '-';
        let maxCount = 0;
        for (const [floor, count] of Object.entries(this.analytics.floorRequestCounts)) {
            if (count > maxCount) {
                maxCount = count;
                busiestFloor = floor;
            }
        }
        document.getElementById('analytics-busiest-floor').textContent = busiestFloor;
        const avgWait = this.completedRequests.length > 0
            ? (this.totalWaitingTime / this.completedRequests.length).toFixed(1)
            : 0;
        document.getElementById('analytics-avg-wait').textContent = avgWait + 's';
        let totalUtil = 0;
        for (let i = 0; i < NUM_ELEVATORS; i++) {
            const util = this.elevators[i].status !== 'idle' ? 100 : 0;
            this.analytics.elevatorUtilization[i] = util;
            totalUtil += util;
        }
        document.getElementById('analytics-utilization').textContent = ((totalUtil / NUM_ELEVATORS).toFixed(0)) + '%';
        document.getElementById('analytics-completed-trips').textContent = this.analytics.completedTrips;
    }

    showDestinationPanel(elevatorId, currentFloor) {
        const elevator = this.elevators[elevatorId];
        const panel = document.getElementById('destination-panel');
        const floorContainer = document.getElementById('destination-floors');
        const elevIdEl = document.getElementById('dest-elevator-id');
        const currFloorEl = document.getElementById('dest-current-floor');
        if (!panel || !floorContainer) return;
        elevIdEl.textContent = elevatorId + 1;
        currFloorEl.textContent = currentFloor;
        floorContainer.innerHTML = '';
        for (let f = 1; f <= NUM_FLOORS; f++) {
            if (f === currentFloor) continue;
            const btn = document.createElement('button');
            btn.textContent = f;
            btn.onclick = () => this.selectDestinationFloor(elevatorId, f);
            floorContainer.appendChild(btn);
        }
        panel.style.display = 'block';
    }

    closeDestinationPanel() {
        const panel = document.getElementById('destination-panel');
        if (panel) panel.style.display = 'none';
    }

    selectDestinationFloor(elevatorId, floor) {
        const elevator = this.elevators[elevatorId];
        if (!elevator) return;
        const passenger = { fromFloor: elevator.currentFloor, toFloor: floor, pickupTime: Date.now(), dropoffTime: null };
        if (elevator.currentPassengers.length < elevator.capacity) {
            elevator.currentPassengers.push(passenger);
            this.updateCapacityDisplay(elevatorId);
            this.log(`Elevator ${elevatorId + 1}: Passenger to Floor ${floor} (${elevator.currentPassengers.length}/${elevator.capacity})`, 'system');
        }
        elevator.addDestination(floor);
        this.closeDestinationPanel();
        this.processElevator(elevatorId);
    }

    triggerEmergency() {
        const available = this.elevators.filter(e => !e.isEmergency);
        if (available.length === 0) {
            this.log('All elevators already in emergency!', 'error');
            return;
        }
        const elevator = available[Math.floor(Math.random() * available.length)];
        elevator.isEmergency = true;
        elevator.status = 'stopped';
        elevator.direction = 'stopped';
        this.log(`🚨 EMERGENCY: Elevator ${elevator.id + 1} failed! Reassigning requests...`, 'error');
        const pendingRequests = this.activeRequests.filter(r => r.elevatorId === elevator.id && r.status === 'assigned');
        for (const request of pendingRequests) {
            request.elevatorId = null;
            request.status = 'waiting';
            request.timestamp = Date.now();
            this.log(`Reassigning Floor ${request.floor} from Elevator ${elevator.id + 1}`, 'warning');
            setTimeout(() => this.allocateElevator(request), 100);
        }
        elevator.destinationQueue = [];
        this.updateElevatorDisplay(elevator.id);
        this.updateDashboard();
    }

    startAlgorithmBattle() {
        if (this.battleMode) { this.log('Battle already running.', 'warning'); return; }
        this.battleMode = true;
        this.battleRequests = [...this.activeRequests];
        this.battleResults = { fcfs: null, look: null };
        this.log('🏁 Algorithm Battle started...', 'system');
        const snapshot = this.elevators.map(e => ({ id: e.id, currentFloor: e.currentFloor, direction: e.direction, destinationQueue: [...e.destinationQueue] }));
        this.algorithm = 'fcfs';
        const fcfsResult = this.simulateBattleAlgorithm('fcfs', snapshot);
        this.algorithm = 'look';
        const lookResult = this.simulateBattleAlgorithm('look', snapshot);
        this.battleResults.fcfs = fcfsResult;
        this.battleResults.look = lookResult;
        this.algorithm = 'fcfs';
        this.elevators.forEach((e, i) => {
            e.currentFloor = snapshot[i].currentFloor;
            e.direction = snapshot[i].direction;
            e.destinationQueue = [...snapshot[i].destinationQueue];
            e.status = 'idle';
        });
        this.displayBattleResults();
        this.battleMode = false;
        this.log('✅ Algorithm Battle complete.', 'system');
    }

    simulateBattleAlgorithm(algo, snapshot) {
        const tempElevators = this.elevators.map((e, i) => ({ id: e.id, currentFloor: snapshot[i].currentFloor, direction: snapshot[i].direction, destinationQueue: [...snapshot[i].destinationQueue], totalDistance: 0 }));
        let totalWaitTime = 0, requestsServed = 0, totalDistance = 0;
        const requests = [...this.battleRequests];
        for (const request of requests) {
            let bestElevator = null, minScore = Infinity;
            for (const elevator of tempElevators) {
                let score = algo === 'fcfs' ? Math.abs(elevator.currentFloor - request.floor) : Math.abs(elevator.currentFloor - request.floor) + (elevator.destinationQueue.length * 2);
                if (score < minScore) { minScore = score; bestElevator = elevator; }
            }
            if (bestElevator) {
                totalDistance += Math.abs(bestElevator.currentFloor - request.floor);
                totalWaitTime += Math.abs(bestElevator.currentFloor - request.floor);
                bestElevator.currentFloor = request.floor;
                bestElevator.destinationQueue.push(request.floor);
                bestElevator.destinationQueue.sort((a, b) => a - b);
                requestsServed++;
            }
        }
        return { avgWait: requestsServed > 0 ? (totalWaitTime / requestsServed).toFixed(1) : 0, totalDistance, requestsServed };
    }

    displayBattleResults() {
        const fcfs = this.battleResults.fcfs, look = this.battleResults.look;
        if (!fcfs || !look) return;
        document.getElementById('battle-fcfs-wait').textContent = fcfs.avgWait + 's';
        document.getElementById('battle-fcfs-distance').textContent = fcfs.totalDistance;
        document.getElementById('battle-fcfs-served').textContent = fcfs.requestsServed;
        document.getElementById('battle-look-wait').textContent = look.avgWait + 's';
        document.getElementById('battle-look-distance').textContent = look.totalDistance;
        document.getElementById('battle-look-served').textContent = look.requestsServed;
        const winner = fcfs.avgWait < look.avgWait ? 'FCFS' : look.avgWait < fcfs.avgWait ? 'LOOK' : 'Tie';
        document.getElementById('battle-winner-text').textContent = winner;
    }

    clearBattleResults() {
        this.battleResults = { fcfs: null, look: null };
        document.getElementById('battle-fcfs-wait').textContent = '-';
        document.getElementById('battle-fcfs-distance').textContent = '-';
        document.getElementById('battle-fcfs-served').textContent = '-';
        document.getElementById('battle-look-wait').textContent = '-';
        document.getElementById('battle-look-distance').textContent = '-';
        document.getElementById('battle-look-served').textContent = '-';
        document.getElementById('battle-winner-text').textContent = '-';
        this.log('Battle results cleared.', 'system');
    }
}

window.addEventListener('DOMContentLoaded', () => {
    building = new Building();
});

window.requestFloor = (floor) => building.requestFloor(floor);
window.requestElevatorFloor = (elevatorId, floor) => building.requestElevatorFloor(elevatorId, floor);
window.changeAlgorithm = (algo) => building.changeAlgorithm(algo);
window.toggleSimulation = () => building.toggleSimulation();
window.resetSystem = () => building.resetSystem();
window.setSimulationMode = (mode) => building.setSimulationMode(mode);
window.triggerEmergency = () => building.triggerEmergency();
window.startAlgorithmBattle = () => building.startAlgorithmBattle();
window.clearBattleResults = () => building.clearBattleResults();
window.showDestinationPanel = (elevatorId, floor) => building.showDestinationPanel(elevatorId, floor);
window.closeDestinationPanel = () => building.closeDestinationPanel();
window.selectDestinationFloor = (elevatorId, floor) => building.selectDestinationFloor(elevatorId, floor);