// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20Mock} from "@openzeppelin/contracts/mocks/token/ERC20Mock.sol";
import {ISwapRouter02} from "src/interfaces/ISwapRouter02.sol";

contract MockSwapRouter is ISwapRouter02 {
    uint256 public s_inPerOut = 2;
    uint256 public s_shortBy;

    error MockSwapRouter__TooMuchIn(uint256 needed, uint256 max);

    function setRate(uint256 inPerOut) external {
        s_inPerOut = inPerOut;
    }

    function setShortBy(uint256 shortBy) external {
        s_shortBy = shortBy;
    }

    function exactOutputSingle(ExactOutputSingleParams calldata p) external payable returns (uint256 amountIn) {
        amountIn = p.amountOut * s_inPerOut;
        if (amountIn > p.amountInMaximum) revert MockSwapRouter__TooMuchIn(amountIn, p.amountInMaximum);
        IERC20(p.tokenIn).transferFrom(msg.sender, address(this), amountIn);
        ERC20Mock(p.tokenOut).mint(p.recipient, p.amountOut - s_shortBy);
    }
}
