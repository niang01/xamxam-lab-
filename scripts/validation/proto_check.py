"""Référence indépendante pour les codecs MAVLink et Modbus de XAM-XAM LAB (pymavlink 2.4.50, pymodbus 3.16.2).
Usage : python proto_check.py < cas.json → JSON. Entrée : {"mavlink": [{"name", "fields", "seq", "sysid", "compid"}],
"mavlink_decode": ["hex", ...], "modbus": [{"kind": "request"|"response", ...}]}"""
import json, sys
from pymavlink.dialects.v20 import common as mav
from pymodbus.framer import FramerRTU, FramerSocket
from pymodbus.pdu import DecodePDU
import pymodbus.pdu.register_message as R, pymodbus.pdu.bit_message as B

inp = json.load(sys.stdin); out = {"mavlink": [], "mavlink_decode": [], "modbus": []}
for c in inp.get("mavlink", []):
    m = mav.MAVLink(None, srcSystem=c["sysid"], srcComponent=c["compid"]); m.seq = c["seq"]
    msg = getattr(m, c["name"].lower() + "_encode")(**c["fields"])
    out["mavlink"].append(msg.pack(m).hex())
for h in inp.get("mavlink_decode", []):
    m = mav.MAVLink(None); msgs = m.parse_buffer(bytes.fromhex(h)) or []
    out["mavlink_decode"].append([{"name": x.get_type(), **{k: (v if not isinstance(v, bytes) else v.hex()) for k, v in x.to_dict().items() if k != "mavpackettype"}} for x in msgs])
REQ = {1: B.ReadCoilsRequest, 2: B.ReadDiscreteInputsRequest, 3: R.ReadHoldingRegistersRequest, 4: R.ReadInputRegistersRequest}
for c in inp.get("modbus", []):
    fr = FramerSocket if c.get("tcp") else FramerRTU
    fc, u = c["fc"], c["unit"]
    extra = {"transaction_id": c["transaction"]} if c.get("tcp") else {}
    if c["kind"] == "request":
        if fc in REQ: pdu = REQ[fc](address=c["address"], count=c["count"], dev_id=u, **extra)
        elif fc == 5: pdu = B.WriteSingleCoilRequest(address=c["address"], bits=[c["value"]], dev_id=u, **extra)
        elif fc == 6: pdu = R.WriteSingleRegisterRequest(address=c["address"], registers=[c["value"]], dev_id=u, **extra)
        elif fc == 15: pdu = B.WriteMultipleCoilsRequest(address=c["address"], bits=c["values"], dev_id=u, **extra)
        elif fc == 16: pdu = R.WriteMultipleRegistersRequest(address=c["address"], registers=c["values"], dev_id=u, **extra)
        out["modbus"].append(fr(DecodePDU(False)).buildFrame(pdu).hex())
    else:
        if fc in (3, 4): pdu = (R.ReadHoldingRegistersResponse if fc == 3 else R.ReadInputRegistersResponse)(registers=c["registers"], dev_id=u)
        elif fc in (1, 2): pdu = (B.ReadCoilsResponse if fc == 1 else B.ReadDiscreteInputsResponse)(bits=c["bits"], dev_id=u)
        elif fc == 6: pdu = R.WriteSingleRegisterResponse(address=c["address"], registers=[c["value"]], dev_id=u)
        elif fc == 16: pdu = R.WriteMultipleRegistersResponse(address=c["address"], count=c["quantity"], dev_id=u)
        elif fc == "exc": pdu = R.ExceptionResponse(c["function"], c["code"], device_id=u)
        out["modbus"].append(fr(DecodePDU(True)).buildFrame(pdu).hex())
print(json.dumps(out))
